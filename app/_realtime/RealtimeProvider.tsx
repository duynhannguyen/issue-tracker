"use client";

import axios from "axios";
import { useSession } from "next-auth/react";
import {
  createContext,
  type PropsWithChildren,
  useContext,
  useEffect,
  useState,
} from "react";
import { socket as sharedSocket } from "./socket";

export type RealtimeStatus = "off" | "connecting" | "live";

const RealtimeContext = createContext<RealtimeStatus>("off");

export const useRealtimeStatus = () => useContext(RealtimeContext);

const FIRST_DELAY = 1000;
const MAX_DELAY = 30_000;

/** Keeps the socket connected while someone is signed in. */
const RealtimeProvider = ({ children }: PropsWithChildren) => {
  const userId = useSession().data?.user.id;
  const [status, setStatus] = useState<RealtimeStatus>("connecting");

  useEffect(() => {
    // A local const, so that TypeScript knows it isn't null in the functions.
    const socket = sharedSocket;
    if (!socket || !userId) return;
    let delay = FIRST_DELAY;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let latestRequest = 0; // only the newest ticket request is used

    // Runs on every attempt to connect, because a ticket only lives a minute.
    socket.auth = async (send) => {
      const request = ++latestRequest;
      // The server refuses an empty ticket, and then we try again.
      let token: string | null = "";
      try {
        token = (await axios.post("/api/realtime/token")).data.token;
      } catch (error) {
        const signedOut =
          axios.isAxiosError(error) && error.response?.status === 401;
        if (signedOut) token = null;
      }
      // An answer that arrives late, after the user signed out or changed, must
      // not connect anyone.
      if (request !== latestRequest) return;
      if (token === null) {
        // Signed out, or realtime is off: stop trying.
        socket.disconnect();
        setStatus("off");
      } else {
        send({ token });
      }
    };

    const onConnect = () => {
      delay = FIRST_DELAY;
      setStatus("live");
    };
    const onLost = () => {
      setStatus("connecting");
      // socket.io retries by itself after a network problem (`active`), but not
      // after the server disconnected us or refused the ticket.
      if (socket.active) return;
      clearTimeout(timer);
      timer = setTimeout(() => socket.connect(), delay);
      delay = Math.min(delay * 2, MAX_DELAY);
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onLost);
    socket.on("connect_error", onLost);
    socket.connect();

    return () => {
      latestRequest++; // drops a ticket that is still on its way
      clearTimeout(timer);
      socket.off("connect", onConnect);
      socket.off("disconnect", onLost);
      socket.off("connect_error", onLost);
      socket.disconnect();
      setStatus("connecting"); // for the next user
    };
  }, [userId]);

  return (
    <RealtimeContext.Provider value={sharedSocket && userId ? status : "off"}>
      {children}
    </RealtimeContext.Provider>
  );
};

export default RealtimeProvider;
