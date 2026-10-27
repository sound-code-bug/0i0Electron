/**
 * 下载完成后没有立即安装的版本，会在下一次启动时静默安装。
 * 返回值表示当前启动是否应该退出（安装程序已经接管）。
 */
export declare function installPendingUpdateOnBoot(): Promise<boolean>;
export declare function update(win: Electron.BrowserWindow): void;
