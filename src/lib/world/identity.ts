// Flux lane: MiniKit identity helpers + IDKit proof verification.
import { MiniKit } from "@worldcoin/minikit-js";

export async function getUserByAddress(addr: string) { return MiniKit.getUserByAddress(addr); }
export async function getUserByUsername(username: string) { return MiniKit.getUserByUsername(username); }
// SIWE handshake + backend verify route land in src/app/api/world/ (Nimbus shell wiring per #97 map).
