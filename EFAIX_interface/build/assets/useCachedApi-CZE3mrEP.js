import{e as y,r as a,p as i,d as k}from"./index-B6_fgjTo.js";/**
 * @license lucide-react v0.487.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const m=[["path",{d:"m12 19-7-7 7-7",key:"1l729n"}],["path",{d:"M19 12H5",key:"x3x0zl"}]],x=y("arrow-left",m);/**
 * @license lucide-react v0.487.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const v=[["path",{d:"m21 16-4 4-4-4",key:"f6ql7i"}],["path",{d:"M17 20V4",key:"1ejh1v"}],["path",{d:"m3 8 4-4 4 4",key:"11wl7u"}],["path",{d:"M7 4v16",key:"1glfcx"}]],A=y("arrow-up-down",v);function E(e,t={}){const n=t.enabled!==!1,f=a.useMemo(()=>n?i(e).value??t.initialData??null:t.initialData??null,[n,t.initialData,e]),[o,l]=a.useState(f),[D,r]=a.useState(n&&f==null),[w,d]=a.useState(!1),c=a.useRef(e);a.useEffect(()=>{c.current=e},[e]),a.useEffect(()=>{if(!n)return;const s=i(e).value;s!=null?(l(s),r(!1)):t.initialData!=null?(l(t.initialData),r(!1)):(l(null),r(!0))},[n,e]);const h=async()=>{if(!n)return;i(c.current).value!=null||o!=null?d(!0):r(!0);try{const u=await k(c.current);l(u)}catch(u){t.onError?.(u)}finally{r(!1),d(!1)}};return a.useEffect(()=>{h()},[n,e]),{data:o,setData:l,loading:D,refreshing:w,refetch:h}}export{x as A,A as a,E as u};
