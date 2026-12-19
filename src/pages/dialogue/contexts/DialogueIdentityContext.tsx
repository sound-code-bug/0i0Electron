import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { message } from "@/components/ui/message";
import { getClientToken } from "@/services/api";
import {
  getConversationState,
  resetConversationIdentity,
  updateConversationIdentity,
} from "@/services/api/client-chat";
import { updateProfile } from "@/services/api/client-user";
import { useAuthStore } from "@/stores/authStore";
import type { DialogueIdentity } from "../data";
import {
  DEFAULT_IDENTITY,
  toDialogueIdentity,
} from "../utils/dialogue-data";

interface DialogueIdentityContextValue {
  globalIdentity: DialogueIdentity;
  globalAvatarUrl: string;
  effectiveIdentity: DialogueIdentity;
  currentLocalIdentity: DialogueIdentity | null;
  savingGlobalIdentity: boolean;
  savingLocalIdentity: boolean;
  canSaveGlobalIdentity: boolean;
  canSaveLocalIdentity: boolean;
  setGlobalIdentity: (identity: DialogueIdentity) => void;
  setLocalIdentity: (identity: DialogueIdentity) => void;
  saveGlobalIdentity: () => Promise<void>;
  saveLocalIdentity: () => Promise<void>;
  setLocalIdentityEnabled: (enabled: boolean) => Promise<void>;
}

const DialogueIdentityContext =
  createContext<DialogueIdentityContextValue | null>(null);

interface DialogueIdentityProviderProps {
  activeId: string;
  children: ReactNode;
}

export function DialogueIdentityProvider({
  activeId,
  children,
}: DialogueIdentityProviderProps) {
  const [globalIdentity, setGlobalIdentity] =
    useState<DialogueIdentity>(DEFAULT_IDENTITY);
  const [localIdentities, setLocalIdentities] = useState<
    Record<string, DialogueIdentity | null>
  >({});
  const [savingGlobalIdentity, setSavingGlobalIdentity] = useState(false);
  const [savingLocalIdentity, setSavingLocalIdentity] = useState(false);
  const authUserInfo = useAuthStore((state) => state.userInfo);
  const fetchUserInfo = useAuthStore((state) => state.fetchUserInfo);
  const isLoggedIn = useAuthStore((state) => Boolean(state.user));

  useEffect(() => {
    if (!isLoggedIn) return;
    if (!authUserInfo) {
      void fetchUserInfo();
      return;
    }
    setGlobalIdentity(toDialogueIdentity(authUserInfo));
  }, [authUserInfo, fetchUserInfo, isLoggedIn]);

  useEffect(() => {
    if (!activeId || !getClientToken()) return;
    let active = true;
    void getConversationState(activeId)
      .then((response) => {
        if (!active) return;
        setLocalIdentities((current) => ({
          ...current,
          [activeId]: response.data?.user_identity
            ? {
                name: response.data.user_identity.name ?? "",
                avatar: response.data.user_identity.avatar ?? "",
                desc: response.data.user_identity.description ?? "",
              }
            : null,
        }));
      })
      .catch(() => {
        // 新会话或未配置单独身份时保留全局身份。
      });
    return () => {
      active = false;
    };
  }, [activeId]);

  const currentLocalIdentity = localIdentities[activeId] ?? null;
  const effectiveIdentity = useMemo(
    () => currentLocalIdentity || globalIdentity,
    [currentLocalIdentity, globalIdentity],
  );
  const canPersistActiveConversation =
    isLoggedIn && Boolean(activeId) && !activeId.startsWith("local-");

  const setLocalIdentity = useCallback(
    (identity: DialogueIdentity) => {
      if (!activeId) return;
      setLocalIdentities((current) => ({
        ...current,
        [activeId]: identity,
      }));
    },
    [activeId],
  );

  const saveGlobalIdentity = useCallback(async () => {
    if (!isLoggedIn) {
      message.warning("登录后才能保存全局身份");
      return;
    }

    const name = globalIdentity.name.trim();
    if (!name) {
      message.warning("请输入名字");
      return;
    }

    setSavingGlobalIdentity(true);
    try {
      const response = await updateProfile({
        user_nickname: name,
        profile_avatar_text: globalIdentity.avatar.slice(0, 1),
        profile_description: globalIdentity.desc,
      });
      if (response?.status !== 200 || !response.data) {
        throw new Error(response?.info || "保存全局身份失败");
      }
      // 全局身份也是账号资料：用保存接口的返回值直接同步 store，
      // 让设置页、侧边栏里的昵称/头像同时更新，不被更早的资料请求覆盖。
      useAuthStore.getState().applyUserProfile(response.data);
      setGlobalIdentity(toDialogueIdentity(response.data));
      message.success("全局身份已保存");
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "保存全局身份失败",
      );
    } finally {
      setSavingGlobalIdentity(false);
    }
  }, [fetchUserInfo, globalIdentity, isLoggedIn]);

  const saveLocalIdentity = useCallback(async () => {
    const identity = localIdentities[activeId];
    if (!identity || !canPersistActiveConversation) return;

    const name = identity.name.trim();
    if (!name) {
      message.warning("请输入名字");
      return;
    }

    setSavingLocalIdentity(true);
    try {
      const response = await updateConversationIdentity(activeId, {
        name,
        avatar: identity.avatar.slice(0, 1),
        description: identity.desc,
      });
      if (response?.status !== 200) {
        throw new Error(response?.info || "保存当前会话身份失败");
      }
      message.success("当前会话身份已保存");
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "保存当前会话身份失败",
      );
    } finally {
      setSavingLocalIdentity(false);
    }
  }, [activeId, canPersistActiveConversation, localIdentities]);

  const setLocalIdentityEnabled = useCallback(
    async (enabled: boolean) => {
      if (!activeId) {
        message.warning("请先选择会话");
        return;
      }

      const previous = localIdentities[activeId] ?? null;
      if (!enabled) {
        setLocalIdentities((current) => ({ ...current, [activeId]: null }));
        if (!canPersistActiveConversation) return;

        setSavingLocalIdentity(true);
        try {
          const response = await resetConversationIdentity(activeId);
          if (response?.status !== 200) {
            throw new Error(response?.info || "恢复全局身份失败");
          }
          message.success("已恢复使用全局身份");
        } catch (error) {
          setLocalIdentities((current) => ({
            ...current,
            [activeId]: previous,
          }));
          message.error(
            error instanceof Error ? error.message : "恢复全局身份失败",
          );
        } finally {
          setSavingLocalIdentity(false);
        }
        return;
      }

      const nextIdentity = { ...effectiveIdentity };
      setLocalIdentities((current) => ({
        ...current,
        [activeId]: nextIdentity,
      }));
      if (!canPersistActiveConversation) return;

      setSavingLocalIdentity(true);
      try {
        const response = await updateConversationIdentity(activeId, {
          name: nextIdentity.name,
          avatar: nextIdentity.avatar.slice(0, 1),
          description: nextIdentity.desc,
        });
        if (response?.status !== 200) {
          throw new Error(response?.info || "启用会话身份失败");
        }
        message.success("已启用当前会话独立身份");
      } catch (error) {
        setLocalIdentities((current) => ({
          ...current,
          [activeId]: previous,
        }));
        message.error(
          error instanceof Error ? error.message : "启用会话身份失败",
        );
      } finally {
        setSavingLocalIdentity(false);
      }
    },
    [
      activeId,
      canPersistActiveConversation,
      effectiveIdentity,
      localIdentities,
    ],
  );

  const value = useMemo<DialogueIdentityContextValue>(
    () => ({
      globalIdentity,
      globalAvatarUrl: authUserInfo?.avatar || authUserInfo?.user_pic || "",
      effectiveIdentity,
      currentLocalIdentity,
      savingGlobalIdentity,
      savingLocalIdentity,
      canSaveGlobalIdentity: isLoggedIn,
      canSaveLocalIdentity:
        canPersistActiveConversation && Boolean(currentLocalIdentity),
      setGlobalIdentity,
      setLocalIdentity,
      saveGlobalIdentity,
      saveLocalIdentity,
      setLocalIdentityEnabled,
    }),
    [
      authUserInfo,
      canPersistActiveConversation,
      currentLocalIdentity,
      effectiveIdentity,
      globalIdentity,
      isLoggedIn,
      saveGlobalIdentity,
      saveLocalIdentity,
      savingGlobalIdentity,
      savingLocalIdentity,
      setLocalIdentity,
      setLocalIdentityEnabled,
    ],
  );

  return (
    <DialogueIdentityContext.Provider value={value}>
      {children}
    </DialogueIdentityContext.Provider>
  );
}

export function useDialogueIdentity(): DialogueIdentityContextValue {
  const context = useContext(DialogueIdentityContext);
  if (!context) {
    throw new Error(
      "useDialogueIdentity must be used within DialogueIdentityProvider",
    );
  }
  return context;
}
