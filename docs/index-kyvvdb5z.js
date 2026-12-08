import{p,ze}from"./index-j7zmgcx1.js";var s={};function Bt(r,o,n){let t=2166136261;for(let e=0;e<o;e++)t^=r[e].uid,t=Math.imul(t,16777619),t>>>=0;return s[t]||f(r,o,t,n)}function f(r,o,n,t){let e={},i=0;for(let u=0;u<t;u++){let d=u<o?r[u]:p.EMPTY.source;e[i++]=d.source,e[i++]=d.style}let c=new ze(e);return s[n]=c,c}
export{Bt};
