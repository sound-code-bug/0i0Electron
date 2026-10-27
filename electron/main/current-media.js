import { execFile } from 'node:child_process';
import { parseCurrentMediaOutput, } from '../../src/services/desktop-media';
const CURRENT_MEDIA_SCRIPT = String.raw `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Write-MediaJson($value) {
  $value | ConvertTo-Json -Compress
}

$smtcError = ''
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asyncOperationTypeName = 'IAsyncOperation' + [char]96 + '1'
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and
    $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq $asyncOperationTypeName
  })[0]

  function Await-Operation($operation, [Type]$resultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($resultType)
    $task = $asTask.Invoke($null, @($operation))
    $task.Wait(-1) | Out-Null
    $task.Result
  }

  [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime] | Out-Null
  $manager = Await-Operation (
    [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()
  ) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  $session = $manager.GetCurrentSession()

  if ($null -eq $session) {
    throw 'no media session'
  }

  $media = Await-Operation (
    $session.TryGetMediaPropertiesAsync()
  ) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  $playback = $session.GetPlaybackInfo()

  Write-MediaJson @{
    available = $true
    title = [string]$media.Title
    artist = [string]$media.Artist
    album = [string]$media.AlbumTitle
    status = [string]$playback.PlaybackStatus
    source = [string]$session.SourceAppUserModelId
  }
  exit 0
} catch {
  $exception = $_.Exception
  while ($null -ne $exception.InnerException) {
    $exception = $exception.InnerException
  }
  $smtcError = [string]$exception.Message
}

$audioSessions = @()
$audioError = ''
try {
  Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace Oi0DesktopMedia
{
    public enum DataFlow { Render, Capture, All }
    public enum Role { Console, Multimedia, Communications }
    public enum SessionState { Inactive = 0, Active = 1, Expired = 2 }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    public class MMDeviceEnumeratorComObject
    {
    }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IMMDeviceEnumerator
    {
        int EnumAudioEndpoints(DataFlow dataFlow, int stateMask, out IntPtr devices);
        int GetDefaultAudioEndpoint(DataFlow dataFlow, Role role, out IMMDevice endpoint);
        int GetDevice(string id, out IMMDevice device);
        int RegisterEndpointNotificationCallback(IntPtr client);
        int UnregisterEndpointNotificationCallback(IntPtr client);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IMMDevice
    {
        int Activate(ref Guid iid, int classContext, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object instance);
        int OpenPropertyStore(int access, out IntPtr properties);
        int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        int GetState(out int state);
    }

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IAudioSessionManager2
    {
        int GetAudioSessionControl(ref Guid audioSessionGuid, int streamFlags, [MarshalAs(UnmanagedType.IUnknown)] out object sessionControl);
        int GetSimpleAudioVolume(ref Guid audioSessionGuid, int streamFlags, out IntPtr audioVolume);
        int GetSessionEnumerator(out IAudioSessionEnumerator sessionEnumerator);
        int RegisterSessionNotification(IntPtr sessionNotification);
        int UnregisterSessionNotification(IntPtr sessionNotification);
        int RegisterDuckNotification(string sessionId, IntPtr duckNotification);
        int UnregisterDuckNotification(IntPtr duckNotification);
    }

    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IAudioSessionEnumerator
    {
        int GetCount(out int sessionCount);
        int GetSession(int sessionIndex, [MarshalAs(UnmanagedType.IUnknown)] out object session);
    }

    [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IAudioSessionControl2
    {
        int GetState(out SessionState state);
        int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string displayName);
        int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string displayName, ref Guid eventContext);
        int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string iconPath);
        int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string iconPath, ref Guid eventContext);
        int GetGroupingParam(out Guid groupingParam);
        int SetGroupingParam(ref Guid groupingParam, ref Guid eventContext);
        int RegisterAudioSessionNotification(IntPtr client);
        int UnregisterAudioSessionNotification(IntPtr client);
        int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string sessionIdentifier);
        int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string sessionInstanceIdentifier);
        int GetProcessId(out uint processId);
        int IsSystemSoundsSession();
        int SetDuckingPreference(bool optOut);
    }

    public sealed class AudioSessionSnapshot
    {
        public uint ProcessId { get; set; }
        public string Source { get; set; }
        public string Status { get; set; }
        public bool Active { get; set; }
        public string Identifier { get; set; }
    }

    public static class AudioSessionProbe
    {
        private static string SourceFromIdentifier(string identifier)
        {
            if (string.IsNullOrWhiteSpace(identifier))
            {
                return string.Empty;
            }

            int suffix = identifier.IndexOf("%b", StringComparison.Ordinal);
            string path = suffix >= 0 ? identifier.Substring(0, suffix) : identifier;
            int separator = path.LastIndexOf('\\');
            return separator >= 0 ? path.Substring(separator + 1) : path;
        }

        public static AudioSessionSnapshot[] GetSessions()
        {
            var rows = new List<AudioSessionSnapshot>();
            var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
            IMMDevice device;
            int hr = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia, out device);
            if (hr != 0)
            {
                return rows.ToArray();
            }

            Guid iid = typeof(IAudioSessionManager2).GUID;
            object managerObject;
            hr = device.Activate(ref iid, 23, IntPtr.Zero, out managerObject);
            if (hr != 0)
            {
                return rows.ToArray();
            }

            var manager = (IAudioSessionManager2)managerObject;
            IAudioSessionEnumerator sessions;
            hr = manager.GetSessionEnumerator(out sessions);
            if (hr != 0)
            {
                return rows.ToArray();
            }

            int count;
            sessions.GetCount(out count);
            for (int index = 0; index < count; index++)
            {
                try
                {
                    object sessionObject;
                    hr = sessions.GetSession(index, out sessionObject);
                    if (hr != 0)
                    {
                        continue;
                    }

                    var session = (IAudioSessionControl2)sessionObject;
                    uint processId;
                    if (session.GetProcessId(out processId) != 0)
                    {
                        continue;
                    }

                    SessionState state;
                    if (session.GetState(out state) != 0)
                    {
                        continue;
                    }

                    string identifier;
                    if (session.GetSessionIdentifier(out identifier) != 0)
                    {
                        identifier = string.Empty;
                    }

                    rows.Add(new AudioSessionSnapshot
                    {
                        ProcessId = processId,
                        Source = SourceFromIdentifier(identifier),
                        Status = state.ToString(),
                        Active = state == SessionState.Active,
                        Identifier = identifier ?? string.Empty
                    });
                }
                catch
                {
                    // A session can disappear while enumerating it.
                }
            }

            rows.Sort((left, right) =>
            {
                int active = right.Active.CompareTo(left.Active);
                return active != 0 ? active : string.Compare(left.Source, right.Source, StringComparison.OrdinalIgnoreCase);
            });
            return rows.ToArray();
        }
    }
}
'@

  $audioSessions = @(
    [Oi0DesktopMedia.AudioSessionProbe]::GetSessions() | ForEach-Object {
      @{
        source = [string]$_.Source
        status = [string]$_.Status
        active = [bool]$_.Active
        process_id = [int]$_.ProcessId
      }
    }
  )
} catch {
  $exception = $_.Exception
  while ($null -ne $exception.InnerException) {
    $exception = $exception.InnerException
  }
  $audioError = [string]$exception.Message
}

$activeAudio = @($audioSessions | Where-Object { $_.active })
if ($activeAudio.Count -gt 0) {
  $messageKey = if ($smtcError -ne '') {
    'active_audio_without_metadata'
  } else {
    'current_media_without_title'
  }
} elseif ($audioSessions.Count -gt 0) {
  $messageKey = 'no_active_audio'
} else {
  $messageKey = 'no_media_session'
}

Write-MediaJson @{
  available = $false
  message_key = $messageKey
  diagnostic_code = 'system_media_unavailable'
  audio_sessions = $audioSessions
}
`;
/** 读取 Windows 当前媒体会话；其他平台返回明确的不可用结果。 */
export function readCurrentMedia() {
    if (process.platform !== 'win32') {
        return Promise.resolve({
            available: false,
            error: '当前系统不支持读取系统媒体会话',
        });
    }
    return new Promise((resolve, reject) => {
        execFile('powershell.exe', [
            '-NoLogo',
            '-NoProfile',
            '-NonInteractive',
            '-ExecutionPolicy',
            'Bypass',
            '-Command',
            CURRENT_MEDIA_SCRIPT,
        ], {
            encoding: 'utf8',
            timeout: 12_000,
            maxBuffer: 1024 * 1024,
            windowsHide: true,
        }, (error, stdout, stderr) => {
            const result = parseCurrentMediaOutput(String(stdout ?? ''));
            if (result) {
                resolve(result);
                return;
            }
            const detail = String(stderr ?? '').trim() || error?.message || '无法读取系统媒体信息';
            reject(new Error(detail));
        });
    });
}
