import { useEffect, useState } from "react";
import { getClientToken } from "@/services/api";
import { getAgentDetail } from "@/services/api/client-characters";
import type { DialogueCharacter, DialogueCharacterId } from "../data";
import { toDialogueCharacter } from "../utils/dialogue-data";

export function useDialogueCharacters(members: DialogueCharacterId[]) {
  const [characters, setCharacters] = useState<
    Record<string, DialogueCharacter>
  >({});
  const memberKey = Array.from(new Set(members.map(String))).join("|");

  useEffect(() => {
    const memberIds = memberKey ? memberKey.split("|") : [];
    if (!memberIds.length || !getClientToken()) return;

    let active = true;
    void Promise.all(
      memberIds.map(async (memberId) => {
        try {
          const response = await getAgentDetail(memberId);
          return response.status === 200 && response.data
            ? toDialogueCharacter(memberId, response.data)
            : null;
        } catch {
          return null;
        }
      }),
    ).then((profiles) => {
      if (!active) return;
      setCharacters((current) => {
        const next = { ...current };
        for (const profile of profiles) {
          if (profile) next[profile.id] = profile;
        }
        return next;
      });
    });

    return () => {
      active = false;
    };
  }, [memberKey]);

  return characters;
}
