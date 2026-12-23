import { io, type Socket } from "socket.io-client";

/** The data of a `changed` event. Ids only: the app has the rest. */
export type ChangedSignal = { groupId: number; issueId?: number };

const url = process.env.NEXT_PUBLIC_SOCKET_URL;

/** One connection for the whole app. Null when realtime is off. */
export const socket: Socket | null = url
  ? io(url, {
      // `RealtimeProvider` connects it, once someone is signed in.
      autoConnect: false,
      // The server may take half a minute to wake up, so never give up.
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 30_000,
    })
  : null;
