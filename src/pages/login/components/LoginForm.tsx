import { useEffect, useRef, useState } from "react";
import { KeyRound, Loader2, Lock, ShieldCheck, User } from "lucide-react";
import Field, { PasswordToggle } from "./Field";
import type { FormCallbacks } from "./types";
import {
  login as apiLogin,
  getCaptcha,
  type CaptchaResult,
} from "@/services/api/client-auth";
import { Button } from "@/components/ui/button";

interface Props {
  callbacks: FormCallbacks;
}

/** 保存密码的存储键（auth: 前缀，会被 resetAuthStore 一并清理） */
const SAVED_KEY = "auth:saved-credentials";

/** 仅做 Base64 混淆、避免明文直观可读，不是加密 */
const encode = (v: string) => btoa(encodeURIComponent(v));
const decode = (v: string) => decodeURIComponent(atob(v));

function readSavedCredentials(): { username: string; password: string } | null {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { username?: string; password?: string };
    if (!data.username || !data.password) return null;
    return { username: decode(data.username), password: decode(data.password) };
  } catch {
    return null;
  }
}

function writeSavedCredentials(username: string, password: string): void {
  try {
    localStorage.setItem(
      SAVED_KEY,
      JSON.stringify({ username: encode(username), password: encode(password) }),
    );
  } catch {
    /* 存储不可用时忽略 */
  }
}

function clearSavedCredentials(): void {
  try {
    localStorage.removeItem(SAVED_KEY);
  } catch {
    /* ignore */
  }
}

/** 账号密码登录表单（后端 API） */
export default function LoginForm({ callbacks }: Props) {
  // 仅在挂载时读取一次本机保存的账号密码
  const [saved] = useState(readSavedCredentials);
  const [username, setAccount] = useState(saved?.username ?? "");
  const [password, setPassword] = useState(saved?.password ?? "");
  const [savePassword, setSavePassword] = useState(saved !== null);
  const [showPassword, setShowPassword] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const [code, setcode] = useState("");
  const [captcha, setCaptcha] = useState<CaptchaResult["data"] | null>(null);
  const [captchaError, setCaptchaError] = useState("");
  const captchaRef = useRef(false);

  const [submitting, setSubmitting] = useState(false);

  /** 加载验证码 */
  const refreshCaptcha = async () => {
    try {
      const res = await getCaptcha();
      if (res.status === 200 && res.data) {
        setCaptcha(res.data);
      }
    } catch {
      /* 验证码加载失败不影响表单 */
    }
  };

  useEffect(() => {
    if (!captchaRef.current) {
      captchaRef.current = true;
      void refreshCaptcha();
    }
  }, []);

  const validate = (): boolean => {
    let ok = true;
    if (!username.trim()) {
      setAccountError("请输入手机号、邮箱或用户名");
      ok = false;
    } else {
      setAccountError("");
    }
    if (!password) {
      setPasswordError("请输入密码");
      ok = false;
    } else {
      setPasswordError("");
    }
    if (!code.trim()) {
      setCaptchaError("请输入验证码");
      ok = false;
    } else {
      setCaptchaError("");
    }
    return ok;
  };

  const handleLogin = async () => {
    if (!validate() || submitting) return;
    setSubmitting(true);
    try {
      const result = await apiLogin({
        username,
        password,
        uuid: captcha?.captchaUuid ?? "",
        code,
      });

      console.log("result", result);
      if (result.status === 200) {
        // 勾选则保存账号密码，未勾选则清除历史记录
        if (savePassword) writeSavedCredentials(username, password);
        else clearSavedCredentials();

        callbacks.onSuccess(result.info || "登录成功", {
          ...result.data,
          _source: "api",
        });
      } else {
        callbacks.onError(result.info || "登录失败");
        // 登录失败后自动刷新验证码，防止旧验证码被复用；同时清空输入与残留的错误提示
        void refreshCaptcha();
        setcode("");
        if (code.trim()) {
          setCaptchaError("验证码错误，请重新输入");
          setCaptchaError("");
        }
      }
    } catch {
      callbacks.onError("网络异常，登录失败，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void handleLogin();
      }}
    >
      <div className="space-y-4">
        <Field
          label="手机号 / 邮箱 / 用户名"
          value={username}
          onChange={(v) => {
            setAccount(v);
            if (accountError) setAccountError("");
          }}
          placeholder="请输入手机号、邮箱或用户名"
          autoComplete="username"
          leftIcon={<User className="size-4" />}
          error={accountError}
        />

        <Field
          label="密码"
          type={showPassword ? "text" : "password"}
          value={password}
          onChange={(v) => {
            setPassword(v);
            if (passwordError) setPasswordError("");
          }}
          placeholder="请输入密码"
          autoComplete="current-password"
          leftIcon={<Lock className="size-4" />}
          error={passwordError}
          rightSlot={
            <PasswordToggle
              visible={showPassword}
              onToggle={() => setShowPassword((v) => !v)}
            />
          }
        />

        {/* 图形验证码 */}
        <div className="flex items-end gap-3 justify-between">
          <Field
            label="验证码"
            value={code}
            onChange={(v) => {
              setcode(v);
              if (captchaError) setCaptchaError("");
            }}
            placeholder="请输入验证码"
            autoComplete="off"
            maxLength={4}
            leftIcon={<ShieldCheck className="size-4" />}
            error={captchaError}
          />
          {captcha?.captchaUrl ? (
            <Button
              type="button"
              onClick={() => void refreshCaptcha()}
              className="mb-0.5 shrink-0 cursor-pointer rounded-lg border border-(--color-border) hover:opacity-80"
              title="点击刷新验证码"
            >
              <img
                src={captcha.captchaUrl}
                alt="验证码"
                className="h-10 w-24 object-cover rounded-md"
              />
            </Button>
          ) : (
            <div className="mb-0.5 flex h-10 w-24 shrink-0 items-center justify-center rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-xs text-(--color-text-secondary)">
              加载中…
            </div>
          )}
        </div>

        {/* 保存密码 */}
        <label className="flex cursor-pointer select-none items-center gap-2">
          <input
            type="checkbox"
            checked={savePassword}
            onChange={(e) => {
              setSavePassword(e.target.checked);
              // 取消勾选时立即清除，避免旧密码残留在本机
              if (!e.target.checked) clearSavedCredentials();
            }}
            className="size-4 cursor-pointer accent-(--color-accent)"
          />
          <span className="text-[13px] text-(--color-text-secondary)">
            保存密码
          </span>
          <span className="text-[11px] text-(--color-text-secondary)/70">
            保存在本机，下次自动填充
          </span>
        </label>
      </div>

      <Button
        type="submit"
        disabled={submitting}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-(--color-accent) text-sm font-semibold text-white transition-all hover:bg-(--color-accent-hover) active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting && <Loader2 className="size-4 animate-spin" />}
        {submitting ? "登录中…" : "登 录"}
      </Button>

      <p className="flex items-center justify-center gap-1 text-[13px] text-(--color-text-secondary)">
        还没有账号？
        <Button
          type="button"
          onClick={() => callbacks.onSwitch("register")}
          className="flex items-center gap-1 font-medium text-(--color-accent) transition-opacity hover:opacity-80"
        >
          <KeyRound className="size-3.5" />
          立即注册
        </Button>
      </p>
    </form>
  );
}
