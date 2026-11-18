import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { DialogueCharacter, DialogueCharacterId } from "../data";
import { useDialogueCharacters } from "../hooks/useDialogueCharacters";

interface DialogueCharactersValue {
  byId: Record<string, DialogueCharacter>;
  byName: Record<string, DialogueCharacter>;
}

const DialogueCharactersContext = createContext<DialogueCharactersValue | null>(
  null,
);

interface DialogueCharactersProviderProps {
  members: DialogueCharacterId[];
  /** 接口已经返回的角色资料，可先于详情请求用于姓名和 NPC 判定。 */
  initialCharacters?: Record<string, DialogueCharacter>;
  children: ReactNode;
}

export function DialogueCharactersProvider({
  members,
  initialCharacters = {},
  children,
}: DialogueCharactersProviderProps) {
  const loadedCharacters = useDialogueCharacters(members);
  const byId = useMemo(
    () => ({ ...initialCharacters, ...loadedCharacters }),
    [initialCharacters, loadedCharacters],
  );
  const byName = useMemo(
    () =>
      Object.fromEntries(
        Object.values(byId).map((character) => [character.name, character]),
      ),
    [byId],
  );

  const value = useMemo(
    () => ({
      byId,
      byName,
    }),
    [byId, byName],
  );

  return (
    <DialogueCharactersContext.Provider value={value}>
      {children}
    </DialogueCharactersContext.Provider>
  );
}

export function useDialogueCharactersContext(): DialogueCharactersValue {
  const context = useContext(DialogueCharactersContext);
  if (!context) {
    throw new Error(
      "useDialogueCharactersContext must be used within DialogueCharactersProvider",
    );
  }
  return context;
}
