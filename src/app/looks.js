import { useSyncExternalStore } from "react";
import { apiRequest } from "../lib/api";

/* Everyone's profile look (avatar image, decoration, frame, name style, banner, colours),
   keyed by user id. Loaded once, refreshed every minute and right after you save yours. */

let looks = {};
let loaded = false;
let inflight = null;
const subs = new Set();
const emit = () => subs.forEach((fn) => fn());

export function refreshLooks() {
  if (inflight) return inflight;
  inflight = apiRequest("/api/looks", { token: "" })
    .then((r) => {
      if (r && r.looks && JSON.stringify(r.looks) !== JSON.stringify(looks)) {
        looks = r.looks;
        emit();
      }
      loaded = true;
    })
    .catch(() => {})
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function setMyLook(uid, look) {
  if (!uid) return;
  looks = { ...looks, [uid]: look || {} };
  emit();
}

let timer = null;
function subscribe(fn) {
  subs.add(fn);
  if (!loaded && !inflight) refreshLooks();
  if (!timer) timer = window.setInterval(() => !document.hidden && refreshLooks(), 60000);
  return () => {
    subs.delete(fn);
    if (!subs.size && timer) {
      window.clearInterval(timer);
      timer = null;
    }
  };
}

const EMPTY = Object.freeze({});
export function useLook(uid) {
  return useSyncExternalStore(subscribe, () => (uid && looks[uid]) || EMPTY);
}
export function useLooks() {
  return useSyncExternalStore(subscribe, () => looks);
}
