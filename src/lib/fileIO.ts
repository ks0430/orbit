/** Choosing and sending files is on the web only for now (fileIO.web.ts): the apps would need a photo and a file
 *  picker (native modules the installed app does not have). They show and open the files added elsewhere. */
import type { NoteFile } from "./notes"

export const CAN_ATTACH = false
export type Chosen = { name: string; size: number; type: string }
export type PickKind = "photos" | "camera" | "file"
export type FileFault = "offline" | "auth" | "tooBig" | "setup" | "failed"
export class FileError extends Error {
  constructor(public fault: FileFault) { super(fault) }
}
export const readyPickers = () => {}
export const pick = (_kind: PickKind, _to: (files: Chosen[]) => void) => {}
export const shrinks = (_f: Chosen): boolean => false
export const previewOf = (_f: Chosen): string | undefined => undefined
export const dropPreview = (_url?: string) => {}
export const attach = async (_f: Chosen, _id: string, _on: (p: number) => void, _stop?: AbortSignal): Promise<NoteFile> => { throw new FileError("failed") }
export const seedDemoFiles = async (_files: NoteFile[]): Promise<void> => {}
