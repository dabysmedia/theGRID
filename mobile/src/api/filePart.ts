import { File } from "expo-file-system"

/**
 * A file on the phone (a picked or captured photo) as the value of a multipart form field.
 *
 * The app's global `fetch` is Expo's (`expo/fetch`), not React Native's. It builds the multipart
 * body itself and only takes parts that can hand over their bytes; React Native's own
 * `{ uri, name, type }` part makes it throw before anything is sent, which the app reported as
 * "Can't reach the server". This part reads the file when the body is built (`bytes()`), and keeps
 * `uri` so React Native's fetch or XMLHttpRequest, which read the file from it, take it too.
 */
export function localFilePart(uri: string, name: string, type: string): Blob {
  return { uri, name, type, bytes: () => new File(uri).bytes() } as unknown as Blob
}
