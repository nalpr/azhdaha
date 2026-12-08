import{u,Te}from"./index-4ah39w3d.js";var p={};function $t(r,o,i){let t=2166136261;for(let e=0;e<o;e++)t^=r[e].uid,t=Math.imul(t,16777619),t>>>=0;return p[t]||f(r,o,t,i)}function f(r,o,i,t){let e={},c=0;for(let n=0;n<t;n++){let s=n<o?r[n]:u.EMPTY.source;e[c++]=s.source,e[c++]=s.style}let d=new Te(e);return p[i]=d,d}
export{$t};
