"use client";
import {useEffect,useState} from "react";
export const CDEX_API=(process.env.NEXT_PUBLIC_CDEX_API_BASE||"https://cdex-backend-y3zs.onrender.com").replace(/\/$/,"");
export function useWalletSession(){
 const [session,setSession]=useState(""),[wallet,setWallet]=useState("");
 useEffect(()=>{const read=()=>{setSession(localStorage.getItem("cdex_wallet_session")||"");setWallet(localStorage.getItem("cdex_wallet_address")||"")};read();window.addEventListener("cdex-wallet-authenticated",read);return()=>window.removeEventListener("cdex-wallet-authenticated",read)},[]);
 return {session,wallet};
}
export async function userApi(path,session,options={}){
 const r=await fetch(CDEX_API+path,{...options,headers:{"Content-Type":"application/json",...(session?{Authorization:"Bearer "+session}:{}),...(options.headers||{})},cache:"no-store"});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(d.error||"Request failed ("+r.status+")");
 return d;
}
