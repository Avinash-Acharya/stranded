/** The download address for one file the agent made for this customer - the
 *  chat's Download card and the Files page both link here. */
export function customerFileHref(team: string, agent: string, path: string): string {
  return `/api/me/file?${new URLSearchParams({ team, agent, path })}`;
}

export type CustomerFile = { path: string; name: string; size: number; mimeType: string; updatedAt: number };

export type CustomerFiles = { files: CustomerFile[]; usedBytes: number; maxBytes: number };

export function customerFilesQueryKey(team: string, agent: string) {
  return ["customer-files", team, agent] as const;
}
