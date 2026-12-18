/** The rich writing box is on the web only (RichField.web.tsx): the apps keep the plain field and never load an
 *  editor. This is what they bundle in its place: nothing. */
import { forwardRef } from "react"
import type { RichFieldHandle, RichFieldProps } from "./RichField.types"

export const RichField = forwardRef<RichFieldHandle, RichFieldProps>(function RichField() { return null })
