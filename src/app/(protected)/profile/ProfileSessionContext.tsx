"use client";

import { createContext, type ReactNode } from "react";

export type ProfileServerSession = {
  walletAddress: string | null;
  username: string | null;
};

export const ProfileSessionContext = createContext<ProfileServerSession>({
  walletAddress: null,
  username: null,
});

export function ProfileSessionProvider({
  walletAddress,
  username,
  children,
}: {
  walletAddress: string | null;
  username: string | null;
  children: ReactNode;
}) {
  return (
    <ProfileSessionContext.Provider value={{ walletAddress, username }}>
      {children}
    </ProfileSessionContext.Provider>
  );
}
