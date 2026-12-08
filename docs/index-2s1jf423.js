import{t,v,d,o,je,rr,Pe,De,le,Ee,H,Ie,_t}from"./index-j7zmgcx1.js";class M{constructor(i){if(typeof i==="number")this.rawBinaryData=new ArrayBuffer(i);else if(i instanceof Uint8Array)this.rawBinaryData=i.buffer;else this.rawBinaryData=i;this.uint32View=new Uint32Array(this.rawBinaryData),this.float32View=new Float32Array(this.rawBinaryData),this.size=this.rawBinaryData.byteLength}get int8View(){if(!this._int8View)this._int8View=new Int8Array(this.rawBinaryData);return this._int8View}get uint8View(){if(!this._uint8View)this._uint8View=new Uint8Array(this.rawBinaryData);return this._uint8View}get int16View(){if(!this._int16View)this._int16View=new Int16Array(this.rawBinaryData);return this._int16View}get int32View(){if(!this._int32View)this._int32View=new Int32Array(this.rawBinaryData);return this._int32View}get float64View(){if(!this._float64Array)this._float64Array=new Float64Array(this.rawBinaryData);return this._float64Array}get bigUint64View(){if(!this._bigUint64Array)this._bigUint64Array=new BigUint64Array(this.rawBinaryData);return this._bigUint64Array}view(i){return this[`${i}View`]}destroy(){this.rawBinaryData=null,this.uint32View=null,this.float32View=null,this.uint16View=null,this._int8View=null,this._uint8View=null,this._int16View=null,this._int32View=null,this._float64Array=null,this._bigUint64Array=null}static sizeOf(i){switch(i){case"int8":case"uint8":return 1;case"int16":case"uint16":return 2;case"int32":case"uint32":case"float32":return 4;default:throw Error(`${i} isn't a valid view type`)}}}function Tn(i,e,r,n){if(r??(r=0),n??(n=Math.min(i.byteLength-r,e.byteLength)),!(r&7)&&!(n&7)){let s=n/8;new Float64Array(e,0,s).set(new Float64Array(i,r,s))}else if(!(r&3)&&!(n&3)){let s=n/4;new Float32Array(e,0,s).set(new Float32Array(i,r,s))}else new Uint8Array(e).set(new Uint8Array(i,r,n))}var X={normal:"normal-npm",add:"add-npm",screen:"screen-npm"},J=((i)=>(i[i.DISABLED=0]="DISABLED",i[i.RENDERING_MASK_ADD=1]="RENDERING_MASK_ADD",i[i.MASK_ACTIVE=2]="MASK_ACTIVE",i[i.INVERSE_MASK_ACTIVE=3]="INVERSE_MASK_ACTIVE",i[i.RENDERING_MASK_REMOVE=4]="RENDERING_MASK_REMOVE",i[i.NONE=5]="NONE",i))(J||{});function V(i,e){if(e.alphaMode==="no-premultiply-alpha")return X[i]||i;return i}var xt=["precision mediump float;","void main(void){","float test = 0.1;","%forloop%","gl_FragColor = vec4(0.0);","}"].join(`
`);function vt(i){let e="";for(let r=0;r<i;++r){if(r>0)e+=`
else `;if(r<i-1)e+=`if(test == ${r}.0){}`}return e}function Zn(i,e){if(i===0)throw Error("Invalid value of `0` passed to `checkMaxIfStatementsInShader`");let r=e.createShader(e.FRAGMENT_SHADER);try{while(!0){let n=xt.replace(/%forloop%/gi,vt(i));if(e.shaderSource(r,n),e.compileShader(r),!e.getShaderParameter(r,e.COMPILE_STATUS))i=i/2|0;else break}}finally{e.deleteShader(r)}return i}var U=null;function Y(){if(U)return U;let i=rr();return U=i.getParameter(i.MAX_TEXTURE_IMAGE_UNITS),U=Zn(U,i),i.getExtension("WEBGL_lose_context")?.loseContext(),U}class D{constructor(){this.ids=Object.create(null),this.textures=[],this.count=0}clear(){for(let i=0;i<this.count;i++){let e=this.textures[i];this.textures[i]=null,this.ids[e.uid]=null}this.count=0}}class L{constructor(){this.renderPipeId="batch",this.action="startBatch",this.start=0,this.size=0,this.textures=new D,this.blendMode="normal",this.topology="triangle-strip",this.canBundle=!0}destroy(){this.textures=null,this.gpuBindGroup=null,this.bindGroup=null,this.batcher=null,this.elements=null}}var T=[],G=0;je.register({clear:()=>{if(T.length>0){for(let i of T)if(i)i.destroy()}T.length=0,G=0}});function q(){return G>0?T[--G]:new L}function Z(i){i.elements=null,T[G++]=i}var P=0,O=class i{constructor(e){if(this.uid=v("batcher"),this.dirty=!0,this.batchIndex=0,this.batches=[],this._elements=[],e={...i.defaultOptions,...e},!e.maxTextures)d("v8.8.0","maxTextures is a required option for Batcher now, please pass it in the options"),e.maxTextures=Y();let{maxTextures:r,attributesInitialSize:n,indicesInitialSize:s}=e;this.attributeBuffer=new M(n*4),this.indexBuffer=new Uint16Array(s),this.maxTextures=r}begin(){this.elementSize=0,this.elementStart=0,this.indexSize=0,this.attributeSize=0;for(let e=0;e<this.batchIndex;e++)Z(this.batches[e]);this.batchIndex=0,this._batchIndexStart=0,this._batchIndexSize=0,this.dirty=!0}add(e){this._elements[this.elementSize++]=e,e._indexStart=this.indexSize,e._attributeStart=this.attributeSize,e._batcher=this,this.indexSize+=e.indexSize,this.attributeSize+=e.attributeSize*this.vertexSize}checkAndUpdateTexture(e,r){let n=e._batch.textures.ids[r._source.uid];if(!n&&n!==0)return!1;return e._textureId=n,e.texture=r,!0}updateElement(e){this.dirty=!0;let r=this.attributeBuffer;if(e.packAsQuad)this.packQuadAttributes(e,r.float32View,r.uint32View,e._attributeStart,e._textureId);else this.packAttributes(e,r.float32View,r.uint32View,e._attributeStart,e._textureId)}break(e){let r=this._elements;if(!r[this.elementStart])return;let n=q(),s=n.textures;s.clear();let l=r[this.elementStart],c=V(l.blendMode,l.texture._source),u=l.topology;if(this.attributeSize*4>this.attributeBuffer.size)this._resizeAttributeBuffer(this.attributeSize*4);if(this.indexSize>this.indexBuffer.length)this._resizeIndexBuffer(this.indexSize);let h=this.attributeBuffer.float32View,m=this.attributeBuffer.uint32View,b=this.indexBuffer,p=this._batchIndexSize,x=this._batchIndexStart,B="startBatch",g=[],A=this.maxTextures;for(let S=this.elementStart;S<this.elementSize;++S){let a=r[S];r[S]=null;let f=a.texture._source,_=V(a.blendMode,f),y=c!==_||u!==a.topology;if(f._batchTick===P&&!y){if(a._textureId=f._textureBindLocation,p+=a.indexSize,a.packAsQuad)this.packQuadAttributes(a,h,m,a._attributeStart,a._textureId),this.packQuadIndex(b,a._indexStart,a._attributeStart/this.vertexSize);else this.packAttributes(a,h,m,a._attributeStart,a._textureId),this.packIndex(a,b,a._indexStart,a._attributeStart/this.vertexSize);a._batch=n,g.push(a);continue}if(s.count>=A||y)this._finishBatch(n,x,p-x,s,c,u,e,B,g),B="renderBatch",x=p,c=_,u=a.topology,n=q(),s=n.textures,s.clear(),g=[],++P;if(f._batchTick=P,a._textureId=f._textureBindLocation=s.count,s.ids[f.uid]=s.count,s.textures[s.count++]=f,a._batch=n,g.push(a),p+=a.indexSize,a.packAsQuad)this.packQuadAttributes(a,h,m,a._attributeStart,a._textureId),this.packQuadIndex(b,a._indexStart,a._attributeStart/this.vertexSize);else this.packAttributes(a,h,m,a._attributeStart,a._textureId),this.packIndex(a,b,a._indexStart,a._attributeStart/this.vertexSize)}if(s.count>0)this._finishBatch(n,x,p-x,s,c,u,e,B,g),x=p,++P;this.elementStart=this.elementSize,this._batchIndexStart=x,this._batchIndexSize=p}_finishBatch(e,r,n,s,l,c,u,h,m){e.gpuBindGroup=null,e.bindGroup=null,e.action=h,e.batcher=this,e.textures=s,e.blendMode=l,e.topology=c,e.start=r,e.size=n,e.elements=m,++P,this.batches[this.batchIndex++]=e,u.add(e)}finish(e){this.break(e)}ensureAttributeBuffer(e){if(e*4<=this.attributeBuffer.size)return;this._resizeAttributeBuffer(e*4)}ensureIndexBuffer(e){if(e<=this.indexBuffer.length)return;this._resizeIndexBuffer(e)}_resizeAttributeBuffer(e){let r=Math.max(e,this.attributeBuffer.size*2),n=new M(r);Tn(this.attributeBuffer.rawBinaryData,n.rawBinaryData),this.attributeBuffer=n}_resizeIndexBuffer(e){let r=this.indexBuffer,n=Math.max(e,r.length*1.5);n+=n%2;let s=n>65535?new Uint32Array(n):new Uint16Array(n);if(s.BYTES_PER_ELEMENT!==r.BYTES_PER_ELEMENT)for(let l=0;l<r.length;l++)s[l]=r[l];else Tn(r.buffer,s.buffer);this.indexBuffer=s}packQuadIndex(e,r,n){e[r]=n+0,e[r+1]=n+1,e[r+2]=n+2,e[r+3]=n+0,e[r+4]=n+2,e[r+5]=n+3}packIndex(e,r,n,s){let{indices:l,indexSize:c,indexOffset:u,attributeOffset:h}=e;for(let m=0;m<c;m++)r[n++]=s+l[m+u]-h}destroy(e={}){if(this.batches===null)return;for(let r=0;r<this.batchIndex;r++)Z(this.batches[r]);if(this.batches=null,this.geometry.destroy(!0),this.geometry=null,e.shader)this.shader?.destroy(),this.shader=null;for(let r=0;r<this._elements.length;r++)if(this._elements[r])this._elements[r]._batch=null;this._elements=null,this.indexBuffer=null,this.attributeBuffer.destroy(),this.attributeBuffer=null}};O.defaultOptions={maxTextures:null,attributesInitialSize:4,indicesInitialSize:6};var tt=O;var gt=new Float32Array(1),bt=new Uint32Array(1);class E extends _t{constructor(){let e=new Ie({data:gt,label:"attribute-batch-buffer",usage:H.VERTEX|H.COPY_DST,shrinkToFit:!1}),r=new Ie({data:bt,label:"index-batch-buffer",usage:H.INDEX|H.COPY_DST,shrinkToFit:!1}),n=24;super({attributes:{aPosition:{buffer:e,format:"float32x2",stride:24,offset:0},aUV:{buffer:e,format:"float32x2",stride:24,offset:8},aColor:{buffer:e,format:"unorm8x4",stride:24,offset:16},aTextureIdAndRound:{buffer:e,format:"uint16x2",stride:24,offset:20}},indexBuffer:r})}}function R(i,e,r){if(i)for(let n in i){let s=n.toLocaleLowerCase(),l=e[s];if(l){let c=i[n];if(n==="header")c=c.replace(/@in\s+[^;]+;\s*/g,"").replace(/@out\s+[^;]+;\s*/g,"");if(r)l.push(`//----${r}----//`);l.push(c)}else o(`${n} placement hook does not exist in shader`)}}var St=/\{\{(.*?)\}\}/g;function k(i){let e={};return(i.match(St)?.map((n)=>n.replace(/[{()}]/g,""))??[]).forEach((n)=>{e[n]=[]}),e}function et(i,e){let r,n=/@in\s+([^;]+);/g;while((r=n.exec(i))!==null)e.push(r[1])}function j(i,e,r=!1){let n=[];et(e,n),i.forEach((u)=>{if(u.header)et(u.header,n)});let s=n;if(r)s.sort();let l=s.map((u,h)=>`       @location(${h}) ${u},`).join(`
`),c=e.replace(/@in\s+[^;]+;\s*/g,"");return c=c.replace("{{in}}",`
${l}
`),c}function rt(i,e){let r,n=/@out\s+([^;]+);/g;while((r=n.exec(i))!==null)e.push(r[1])}function Bt(i){let r=/\b(\w+)\s*:/g.exec(i);return r?r[1]:""}function yt(i){let e=/@.*?\s+/g;return i.replace(e,"")}function it(i,e){let r=[];rt(e,r),i.forEach((h)=>{if(h.header)rt(h.header,r)});let n=0,s=r.sort().map((h)=>{if(h.indexOf("builtin")>-1)return h;return`@location(${n++}) ${h}`}).join(`,
`),l=r.sort().map((h)=>`       var ${yt(h)};`).join(`
`),c=`return VSOutput(
            ${r.sort().map((h)=>` ${Bt(h)}`).join(`,
`)});`,u=e.replace(/@out\s+[^;]+;\s*/g,"");return u=u.replace("{{struct}}",`
${s}
`),u=u.replace("{{start}}",`
${l}
`),u=u.replace("{{return}}",`
${c}
`),u}function N(i,e){let r=i;for(let n in e){let s=e[n];if(s.join(`
`).length)r=r.replace(`{{${n}}}`,`//-----${n} START-----//
${s.join(`
`)}
//----${n} FINISH----//`);else r=r.replace(`{{${n}}}`,"")}return r}var w=Object.create(null),F=new Map,At=0;function nt({template:i,bits:e}){let r=st(i,e);if(w[r])return w[r];let{vertex:n,fragment:s}=wt(i,e);return w[r]=at(n,s,e),w[r]}function ot({template:i,bits:e}){let r=st(i,e);if(w[r])return w[r];return w[r]=at(i.vertex,i.fragment,e),w[r]}function wt(i,e){let r=e.map((c)=>c.vertex).filter((c)=>!!c),n=e.map((c)=>c.fragment).filter((c)=>!!c),s=j(r,i.vertex,!0);s=it(r,s);let l=j(n,i.fragment,!0);return{vertex:s,fragment:l}}function st(i,e){return e.map((r)=>{if(!F.has(r))F.set(r,At++);return F.get(r)}).sort((r,n)=>r-n).join("-")+i.vertex+i.fragment}function at(i,e,r){let n=k(i),s=k(e);return r.forEach((l)=>{R(l.vertex,n,l.name),R(l.fragment,s,l.name)}),{vertex:N(i,n),fragment:N(e,s)}}var ut=`
    @in aPosition: vec2<f32>;
    @in aUV: vec2<f32>;

    @out @builtin(position) vPosition: vec4<f32>;
    @out vUV : vec2<f32>;
    @out vColor : vec4<f32>;

    {{header}}

    struct VSOutput {
        {{struct}}
    };

    @vertex
    fn main( {{in}} ) -> VSOutput {

        var worldTransformMatrix = globalUniforms.uWorldTransformMatrix;
        var modelMatrix = mat3x3<f32>(
            1.0, 0.0, 0.0,
            0.0, 1.0, 0.0,
            0.0, 0.0, 1.0
          );
        var position = aPosition;
        var uv = aUV;

        {{start}}

        vColor = vec4<f32>(1., 1., 1., 1.);

        {{main}}

        vUV = uv;

        var modelViewProjectionMatrix = globalUniforms.uProjectionMatrix * worldTransformMatrix * modelMatrix;

        vPosition =  vec4<f32>((modelViewProjectionMatrix *  vec3<f32>(position, 1.0)).xy, 0.0, 1.0);

        vColor *= globalUniforms.uWorldColorAlpha;

        {{end}}

        {{return}}
    };
`,lt=`
    @in vUV : vec2<f32>;
    @in vColor : vec4<f32>;

    {{header}}

    @fragment
    fn main(
        {{in}}
      ) -> @location(0) vec4<f32> {

        {{start}}

        var outColor:vec4<f32>;

        {{main}}

        var finalColor:vec4<f32> = outColor * vColor;

        {{end}}

        return finalColor;
      };
`,ct=`
    in vec2 aPosition;
    in vec2 aUV;

    out vec4 vColor;
    out vec2 vUV;

    {{header}}

    void main(void){

        mat3 worldTransformMatrix = uWorldTransformMatrix;
        mat3 modelMatrix = mat3(
            1.0, 0.0, 0.0,
            0.0, 1.0, 0.0,
            0.0, 0.0, 1.0
          );
        vec2 position = aPosition;
        vec2 uv = aUV;

        {{start}}

        vColor = vec4(1.);

        {{main}}

        vUV = uv;

        mat3 modelViewProjectionMatrix = uProjectionMatrix * worldTransformMatrix * modelMatrix;

        gl_Position = vec4((modelViewProjectionMatrix * vec3(position, 1.0)).xy, 0.0, 1.0);

        vColor *= uWorldColorAlpha;

        {{end}}
    }
`,ht=`

    in vec4 vColor;
    in vec2 vUV;

    out vec4 finalColor;

    {{header}}

    void main(void) {

        {{start}}

        vec4 outColor;

        {{main}}

        finalColor = outColor * vColor;

        {{end}}
    }
`;var ft={name:"global-uniforms-bit",vertex:{header:`
        struct GlobalUniforms {
            uProjectionMatrix:mat3x3<f32>,
            uWorldTransformMatrix:mat3x3<f32>,
            uWorldColorAlpha: vec4<f32>,
            uResolution: vec2<f32>,
        }

        @group(0) @binding(0) var<uniform> globalUniforms : GlobalUniforms;
        `}};var dt={name:"global-uniforms-bit",vertex:{header:`
          uniform mat3 uProjectionMatrix;
          uniform mat3 uWorldTransformMatrix;
          uniform vec4 uWorldColorAlpha;
          uniform vec2 uResolution;
        `}};function tn({bits:i,name:e}){let r=nt({template:{fragment:lt,vertex:ut},bits:[ft,...i]});return De.from({name:e,vertex:{source:r.vertex,entryPoint:"main"},fragment:{source:r.fragment,entryPoint:"main"}})}function nn({bits:i,name:e}){return new Pe({name:e,...ot({template:{vertex:ct,fragment:ht},bits:[dt,...i]})})}var qn={name:"color-bit",vertex:{header:`
            @in aColor: vec4<f32>;
        `,main:`
            vColor *= vec4<f32>(aColor.rgb * aColor.a, aColor.a);
        `}},Hn={name:"color-bit",vertex:{header:`
            in vec4 aColor;
        `,main:`
            vColor *= vec4(aColor.rgb * aColor.a, aColor.a);
        `}};var Q={};function It(i){let e=[];if(i===1)e.push("@group(1) @binding(0) var textureSource1: texture_2d<f32>;"),e.push("@group(1) @binding(1) var textureSampler1: sampler;");else{let r=0;for(let n=0;n<i;n++)e.push(`@group(1) @binding(${r++}) var textureSource${n+1}: texture_2d<f32>;`),e.push(`@group(1) @binding(${r++}) var textureSampler${n+1}: sampler;`)}return e.join(`
`)}function Ut(i){let e=[];if(i===1)e.push("outColor = textureSampleGrad(textureSource1, textureSampler1, vUV, uvDx, uvDy);");else{e.push("switch vTextureId {");for(let r=0;r<i;r++){if(r===i-1)e.push("  default:{");else e.push(`  case ${r}:{`);e.push(`      outColor = textureSampleGrad(textureSource${r+1}, textureSampler${r+1}, vUV, uvDx, uvDy);`),e.push("      break;}")}e.push("}")}return e.join(`
`)}function Yn(i){if(!Q[i])Q[i]={name:"texture-batch-bit",vertex:{header:`
                @in aTextureIdAndRound: vec2<u32>;
                @out @interpolate(flat) vTextureId : u32;
            `,main:`
                vTextureId = aTextureIdAndRound.y;
            `,end:`
                if(aTextureIdAndRound.x == 1)
                {
                    vPosition = vec4<f32>(roundPixels(vPosition.xy, globalUniforms.uResolution), vPosition.zw);
                }
            `},fragment:{header:`
                @in @interpolate(flat) vTextureId: u32;

                ${It(i)}
            `,main:`
                var uvDx = dpdx(vUV);
                var uvDy = dpdy(vUV);

                ${Ut(i)}
            `}};return Q[i]}var W={};function Pt(i){let e=[];for(let r=0;r<i;r++){if(r>0)e.push("else");if(r<i-1)e.push(`if(vTextureId < ${r}.5)`);e.push("{"),e.push(`	outColor = texture(uTextures[${r}], vUV);`),e.push("}")}return e.join(`
`)}function Xn(i){if(!W[i])W[i]={name:"texture-batch-bit",vertex:{header:`
                in vec2 aTextureIdAndRound;
                out float vTextureId;

            `,main:`
                vTextureId = aTextureIdAndRound.y;
            `,end:`
                if(aTextureIdAndRound.x == 1.)
                {
                    gl_Position.xy = roundPixels(gl_Position.xy, uResolution);
                }
            `},fragment:{header:`
                in float vTextureId;

                uniform sampler2D uTextures[${i}];

            `,main:`

                ${Pt(i)}
            `}};return W[i]}var rn={name:"round-pixels-bit",vertex:{header:`
            fn roundPixels(position: vec2<f32>, targetSize: vec2<f32>) -> vec2<f32>
            {
                return (floor(((position * 0.5 + 0.5) * targetSize) + 0.5) / targetSize) * 2.0 - 1.0;
            }
        `}},sn={name:"round-pixels-bit",vertex:{header:`
            vec2 roundPixels(vec2 position, vec2 targetSize)
            {
                return (floor(((position * 0.5 + 0.5) * targetSize) + 0.5) / targetSize) * 2.0 - 1.0;
            }
        `}};var mt={};function Jn(i){let e=mt[i];if(e)return e;let r=new Int32Array(i);for(let n=0;n<i;n++)r[n]=n;return e=mt[i]=new le({uTextures:{value:r,type:"i32",size:i}},{isStatic:!0}),e}class C extends Ee{constructor(i){let e=nn({name:"batch",bits:[Hn,Xn(i),sn]}),r=tn({name:"batch",bits:[qn,Yn(i),rn]});super({glProgram:e,gpuProgram:r,resources:{batchSamplers:Jn(i)}});this.maxTextures=i}}var z=null,pt=class i extends tt{constructor(e){super(e);this.geometry=new E,this.name=i.extension.name,this.vertexSize=6,z??(z=new C(e.maxTextures)),this.shader=z}packAttributes(e,r,n,s,l){let c=l<<16|e.roundPixels&65535,u=e.transform,{a:h,b:m,c:b,d:p,tx:x,ty:B}=u,{positions:g,uvs:A}=e,{color:S,attributeOffset:a}=e,I=a+e.attributeSize;for(let f=a;f<I;f++){let _=f*2,y=g[_],K=g[_+1];r[s++]=h*y+b*K+x,r[s++]=p*K+m*y+B,r[s++]=A[_],r[s++]=A[_+1],n[s++]=S,n[s++]=c}}packQuadAttributes(e,r,n,s,l){let{texture:c,transform:u}=e,{a:h,b:m,c:b,d:p,tx:x,ty:B}=u,g=e.bounds,{maxX:A,minX:S,maxY:a,minY:I}=g,f=c.uvs,_=e.color,y=l<<16|e.roundPixels&65535;r[s+0]=h*S+b*I+x,r[s+1]=p*I+m*S+B,r[s+2]=f.x0,r[s+3]=f.y0,n[s+4]=_,n[s+5]=y,r[s+6]=h*A+b*I+x,r[s+7]=p*I+m*A+B,r[s+8]=f.x1,r[s+9]=f.y1,n[s+10]=_,n[s+11]=y,r[s+12]=h*A+b*a+x,r[s+13]=p*a+m*A+B,r[s+14]=f.x2,r[s+15]=f.y2,n[s+16]=_,n[s+17]=y,r[s+18]=h*S+b*a+x,r[s+19]=p*a+m*S+B,r[s+20]=f.x3,r[s+21]=f.y3,n[s+22]=_,n[s+23]=y}_updateMaxTextures(e){if(this.shader.maxTextures===e)return;z=new C(e),this.shader=z}destroy(){this.shader=null,super.destroy()}};pt.extension={type:[t.Batcher],name:"default"};var on=pt;class ce{constructor(i){this.items=Object.create(null);let{renderer:e,type:r,onUnload:n,priority:s,name:l}=i;this._renderer=e,e.gc.addResourceHash(this,"items",r,s??0),this._onUnload=n,this.name=l}add(i){if(this.items[i.uid])return!1;return this.items[i.uid]=i,i.once("unload",this.remove,this),i._gcLastUsed=this._renderer.gc.now,!0}remove(i,...e){if(!this.items[i.uid])return;let r=i._gpuData[this._renderer.uid];if(!r)return;this._onUnload?.(i,...e),i.off("unload",this.remove,this),r.destroy(),i._gpuData[this._renderer.uid]=null,this.items[i.uid]=null}removeAll(...i){Object.values(this.items).forEach((e)=>e&&this.remove(e,...i))}destroy(...i){this.removeAll(...i),this.items=Object.create(null),this._renderer=null,this._onUnload=null}}function Cn(i,e,r){let n=(i>>24&255)/255;e[r++]=(i&255)/255*n,e[r++]=(i>>8&255)/255*n,e[r++]=(i>>16&255)/255*n,e[r++]=n}class Mt{constructor(){this.batcherName="default",this.topology="triangle-list",this.attributeSize=4,this.indexSize=6,this.packAsQuad=!0,this.roundPixels=0,this._attributeStart=0,this._batcher=null,this._batch=null}get blendMode(){return this.renderable.groupBlendMode}get color(){return this.renderable.groupColorAlpha}reset(){this.renderable=null,this.texture=null,this._batcher=null,this._batch=null,this.bounds=null}destroy(){this.reset()}}
export{tn,nn,qn,Hn,Yn,Xn,rn,sn,Mt,Tn,J,Zn,Jn,on,Cn,ce};
