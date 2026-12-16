/** the background photo is web only for now: phones would need a photo picker (a new native module) */
export type SavedPhoto = { avg: string }
export const PHOTO_OK = false
export const savePhoto = async (_file: unknown): Promise<SavedPhoto> => { throw new Error("web only") }
export const loadPhoto = async (): Promise<string | null> => null
export const removePhoto = async (): Promise<void> => {}
