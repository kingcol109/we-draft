// src/hoops/lib/access.js — who gets into We-Draft Hoops: admins, and the
// contributors in hoopsContributors/{uid}. On its own, since the profile page
// (its Hoops button) needs only this. firestore.rules isHoops() is the lock.
import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase";
import { useAuth } from "../../context/AuthContext";

const isContributorDoc = (uid) => getDoc(doc(db, "hoopsContributors", uid)).then((s) => s.exists()).catch(() => false);
export function useHoopsAccess() {
  const { user, profile, authReady } = useAuth();
  const isAdmin = !!user && profile?.role === "admin";
  const [contributor, setContributor] = useState({ uid: null, ok: false });
  const uid = user?.uid || null;
  useEffect(() => {
    if (!uid || isAdmin) return undefined;
    let live = true;
    isContributorDoc(uid).then((ok) => { if (live) setContributor({ uid, ok }); });
    return () => { live = false; };
  }, [uid, isAdmin]);
  const ready = authReady && (!uid || isAdmin || contributor.uid === uid);
  return { ready, isAdmin, allowed: isAdmin || (!!uid && contributor.uid === uid && contributor.ok) };
}
