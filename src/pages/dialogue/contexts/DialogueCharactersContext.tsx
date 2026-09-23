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
  children: ReactNode;
}

export function DialogueCharactersProvider({
  members,
  children,
}: DialogueCharactersProviderProps) {
  const byId = useDialogueCharacters(members);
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
