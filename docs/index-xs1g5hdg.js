import{t,A,h,l,Ke,Cr,Fe,Ue,fe,Te,ne,Be,Pt}from"./index-cjwpyhty.js";class M{constructor(i){if(typeof i==="number")this.rawBinaryData=new ArrayBuffer(i);else if(i instanceof Uint8Array)this.rawBinaryData=i.buffer;else this.rawBinaryData=i;this.uint32View=new Uint32Array(this.rawBinaryData),this.float32View=new Float32Array(this.rawBinaryData),this.size=this.rawBinaryData.byteLength}get int8View(){if(!this._int8View)this._int8View=new Int8Array(this.rawBinaryData);return this._int8View}get uint8View(){if(!this._uint8View)this._uint8View=new Uint8Array(this.rawBinaryData);return this._uint8View}get int16View(){if(!this._int16View)this._int16View=new Int16Array(this.rawBinaryData);return this._int16View}get int32View(){if(!this._int32View)this._int32View=new Int32Array(this.rawBinaryData);return this._int32View}get float64View(){if(!this._float64Array)this._float64Array=new Float64Array(this.rawBinaryData);return this._float64Array}get bigUint64View(){if(!this._bigUint64Array)this._bigUint64Array=new BigUint64Array(this.rawBinaryData);return this._bigUint64Array}view(i){return this[`${i}View`]}destroy(){this.rawBinaryData=null,this.uint32View=null,this.float32View=null,this.uint16View=null,this._int8View=null,this._uint8View=null,this._int16View=null,this._int32View=null,this._float64Array=null,this._bigUint64Array=null}static sizeOf(i){switch(i){case"int8":case"uint8":return 1;case"int16":case"uint16":return 2;case"int32":case"uint32":case"float32":return 4;default:throw Error(`${i} isn't a valid view type`)}}}function Xn(i,e,r,n){if(r??(r=0),n??(n=Math.min(i.byteLength-r,e.byteLength)),!(r&7)&&!(n&7)){let o=n/8;new Float64Array(e,0,o).set(new Float64Array(i,r,o))}else if(!(r&3)&&!(n&3)){let o=n/4;new Float32Array(e,0,o).set(new Float32Array(i,r,o))}else new Uint8Array(e).set(new Uint8Array(i,r,n))}var K={normal:"normal-npm",add:"add-npm",screen:"screen-npm"},ae=((i)=>(i[i.DISABLED=0]="DISABLED",i[i.RENDERING_MASK_ADD=1]="RENDERING_MASK_ADD",i[i.MASK_ACTIVE=2]="MASK_ACTIVE",i[i.INVERSE_MASK_ACTIVE=3]="INVERSE_MASK_ACTIVE",i[i.RENDERING_MASK_REMOVE=4]="RENDERING_MASK_REMOVE",i[i.NONE=5]="NONE",i))(ae||{});function V(i,e){if(e.alphaMode==="no-premultiply-alpha")return K[i]||i;return i}var mt=["precision mediump float;","void main(void){","float test = 0.1;","%forloop%","gl_FragColor = vec4(0.0);","}"].join(`
`);function pt(i){let e="";for(let r=0;r<i;++r){if(r>0)e+=`
else `;if(r<i-1)e+=`if(test == ${r}.0){}`}return e}function vr(i,e){if(i===0)throw Error("Invalid value of `0` passed to `checkMaxIfStatementsInShader`");let r=e.createShader(e.FRAGMENT_SHADER);try{while(!0){let n=mt.replace(/%forloop%/gi,pt(i));if(e.shaderSource(r,n),e.compileShader(r),!e.getShaderParameter(r,e.COMPILE_STATUS))i=i/2|0;else break}}finally{e.deleteShader(r)}return i}var U=null;function X(){if(U)return U;let i=Cr();return U=i.getParameter(i.MAX_TEXTURE_IMAGE_UNITS),U=vr(U,i),i.getExtension("WEBGL_lose_context")?.loseContext(),U}class D{constructor(){this.ids=Object.create(null),this.textures=[],this.count=0}clear(){for(let i=0;i<this.count;i++){let e=this.textures[i];this.textures[i]=null,this.ids[e.uid]=null}this.count=0}}class J{constructor(){this.renderPipeId="batch",this.action="startBatch",this.start=0,this.size=0,this.textures=new D,this.blendMode="normal",this.topology="triangle-strip",this.canBundle=!0}destroy(){this.textures=null,this.gpuBindGroup=null,this.bindGroup=null,this.batcher=null,this.elements=null}}var T=[],G=0;Ke.register({clear:()=>{if(T.length>0){for(let i of T)if(i)i.destroy()}T.length=0,G=0}});function Y(){return G>0?T[--G]:new J}function q(i){i.elements=null,T[G++]=i}var P=0,Z=class i{constructor(e){if(this.uid=A("batcher"),this.dirty=!0,this.batchIndex=0,this.batches=[],this._elements=[],e={...i.defaultOptions,...e},!e.maxTextures)h("v8.8.0","maxTextures is a required option for Batcher now, please pass it in the options"),e.maxTextures=X();let{maxTextures:r,attributesInitialSize:n,indicesInitialSize:o}=e;this.attributeBuffer=new M(n*4),this.indexBuffer=new Uint16Array(o),this.maxTextures=r}begin(){this.elementSize=0,this.elementStart=0,this.indexSize=0,this.attributeSize=0;for(let e=0;e<this.batchIndex;e++)q(this.batches[e]);this.batchIndex=0,this._batchIndexStart=0,this._batchIndexSize=0,this.dirty=!0}add(e){this._elements[this.elementSize++]=e,e._indexStart=this.indexSize,e._attributeStart=this.attributeSize,e._batcher=this,this.indexSize+=e.indexSize,this.attributeSize+=e.attributeSize*this.vertexSize}checkAndUpdateTexture(e,r){let n=e._batch.textures.ids[r._source.uid];if(!n&&n!==0)return!1;return e._textureId=n,e.texture=r,!0}updateElement(e){this.dirty=!0;let r=this.attributeBuffer;if(e.packAsQuad)this.packQuadAttributes(e,r.float32View,r.uint32View,e._attributeStart,e._textureId);else this.packAttributes(e,r.float32View,r.uint32View,e._attributeStart,e._textureId)}break(e){let r=this._elements;if(!r[this.elementStart])return;let n=Y(),o=n.textures;o.clear();let u=r[this.elementStart],c=V(u.blendMode,u.texture._source),a=u.topology;if(this.attributeSize*4>this.attributeBuffer.size)this._resizeAttributeBuffer(this.attributeSize*4);if(this.indexSize>this.indexBuffer.length)this._resizeIndexBuffer(this.indexSize);let f=this.attributeBuffer.float32View,m=this.attributeBuffer.uint32View,_=this.indexBuffer,p=this._batchIndexSize,x=this._batchIndexStart,S="startBatch",v=[],y=this.maxTextures;for(let b=this.elementStart;b<this.elementSize;++b){let s=r[b];r[b]=null;let d=s.texture._source,g=V(s.blendMode,d),B=c!==g||a!==s.topology;if(d._batchTick===P&&!B){if(s._textureId=d._textureBindLocation,p+=s.indexSize,s.packAsQuad)this.packQuadAttributes(s,f,m,s._attributeStart,s._textureId),this.packQuadIndex(_,s._indexStart,s._attributeStart/this.vertexSize);else this.packAttributes(s,f,m,s._attributeStart,s._textureId),this.packIndex(s,_,s._indexStart,s._attributeStart/this.vertexSize);s._batch=n,v.push(s);continue}if(o.count>=y||B)this._finishBatch(n,x,p-x,o,c,a,e,S,v),S="renderBatch",x=p,c=g,a=s.topology,n=Y(),o=n.textures,o.clear(),v=[],++P;if(d._batchTick=P,s._textureId=d._textureBindLocation=o.count,o.ids[d.uid]=o.count,o.textures[o.count++]=d,s._batch=n,v.push(s),p+=s.indexSize,s.packAsQuad)this.packQuadAttributes(s,f,m,s._attributeStart,s._textureId),this.packQuadIndex(_,s._indexStart,s._attributeStart/this.vertexSize);else this.packAttributes(s,f,m,s._attributeStart,s._textureId),this.packIndex(s,_,s._indexStart,s._attributeStart/this.vertexSize)}if(o.count>0)this._finishBatch(n,x,p-x,o,c,a,e,S,v),x=p,++P;this.elementStart=this.elementSize,this._batchIndexStart=x,this._batchIndexSize=p}_finishBatch(e,r,n,o,u,c,a,f,m){e.gpuBindGroup=null,e.bindGroup=null,e.action=f,e.batcher=this,e.textures=o,e.blendMode=u,e.topology=c,e.start=r,e.size=n,e.elements=m,++P,this.batches[this.batchIndex++]=e,a.add(e)}finish(e){this.break(e)}ensureAttributeBuffer(e){if(e*4<=this.attributeBuffer.size)return;this._resizeAttributeBuffer(e*4)}ensureIndexBuffer(e){if(e<=this.indexBuffer.length)return;this._resizeIndexBuffer(e)}_resizeAttributeBuffer(e){let r=Math.max(e,this.attributeBuffer.size*2),n=new M(r);Xn(this.attributeBuffer.rawBinaryData,n.rawBinaryData),this.attributeBuffer=n}_resizeIndexBuffer(e){let r=this.indexBuffer,n=Math.max(e,r.length*1.5);n+=n%2;let o=n>65535?new Uint32Array(n):new Uint16Array(n);if(o.BYTES_PER_ELEMENT!==r.BYTES_PER_ELEMENT)for(let u=0;u<r.length;u++)o[u]=r[u];else Xn(r.buffer,o.buffer);this.indexBuffer=o}packQuadIndex(e,r,n){e[r]=n+0,e[r+1]=n+1,e[r+2]=n+2,e[r+3]=n+0,e[r+4]=n+2,e[r+5]=n+3}packIndex(e,r,n,o){let{indices:u,indexSize:c,indexOffset:a,attributeOffset:f}=e;for(let m=0;m<c;m++)r[n++]=o+u[m+a]-f}destroy(e={}){if(this.batches===null)return;for(let r=0;r<this.batchIndex;r++)q(this.batches[r]);if(this.batches=null,this.geometry.destroy(!0),this.geometry=null,e.shader)this.shader?.destroy(),this.shader=null;for(let r=0;r<this._elements.length;r++)if(this._elements[r])this._elements[r]._batch=null;this._elements=null,this.indexBuffer=null,this.attributeBuffer.destroy(),this.attributeBuffer=null}};Z.defaultOptions={maxTextures:null,attributesInitialSize:4,indicesInitialSize:6};var L=Z;var xt=new Float32Array(1),vt=new Uint32Array(1);class E extends Pt{constructor(){let e=new Be({data:xt,label:"attribute-batch-buffer",usage:ne.VERTEX|ne.COPY_DST,shrinkToFit:!1}),r=new Be({data:vt,label:"index-batch-buffer",usage:ne.INDEX|ne.COPY_DST,shrinkToFit:!1}),n=24;super({attributes:{aPosition:{buffer:e,format:"float32x2",stride:24,offset:0},aUV:{buffer:e,format:"float32x2",stride:24,offset:8},aColor:{buffer:e,format:"unorm8x4",stride:24,offset:16},aTextureIdAndRound:{buffer:e,format:"uint16x2",stride:24,offset:20}},indexBuffer:r})}}function R(i,e,r){if(i)for(let n in i){let o=n.toLocaleLowerCase(),u=e[o];if(u){let c=i[n];if(n==="header")c=c.replace(/@in\s+[^;]+;\s*/g,"").replace(/@out\s+[^;]+;\s*/g,"");if(r)u.push(`//----${r}----//`);u.push(c)}else l(`${n} placement hook does not exist in shader`)}}var gt=/\{\{(.*?)\}\}/g;function k(i){let e={};return(i.match(gt)?.map((n)=>n.replace(/[{()}]/g,""))??[]).forEach((n)=>{e[n]=[]}),e}function O(i,e){let r,n=/@in\s+([^;]+);/g;while((r=n.exec(i))!==null)e.push(r[1])}function j(i,e,r=!1){let n=[];O(e,n),i.forEach((a)=>{if(a.header)O(a.header,n)});let o=n;if(r)o.sort();let u=o.map((a,f)=>`       @location(${f}) ${a},`).join(`
`),c=e.replace(/@in\s+[^;]+;\s*/g,"");return c=c.replace("{{in}}",`
${u}
`),c}function tt(i,e){let r,n=/@out\s+([^;]+);/g;while((r=n.exec(i))!==null)e.push(r[1])}function _t(i){let r=/\b(\w+)\s*:/g.exec(i);return r?r[1]:""}function bt(i){let e=/@.*?\s+/g;return i.replace(e,"")}function et(i,e){let r=[];tt(e,r),i.forEach((f)=>{if(f.header)tt(f.header,r)});let n=0,o=r.sort().map((f)=>{if(f.indexOf("builtin")>-1)return f;return`@location(${n++}) ${f}`}).join(`,
`),u=r.sort().map((f)=>`       var ${bt(f)};`).join(`
`),c=`return VSOutput(
            ${r.sort().map((f)=>` ${_t(f)}`).join(`,
`)});`,a=e.replace(/@out\s+[^;]+;\s*/g,"");return a=a.replace("{{struct}}",`
${o}
`),a=a.replace("{{start}}",`
${u}
`),a=a.replace("{{return}}",`
${c}
`),a}function H(i,e){let r=i;for(let n in e){let o=e[n];if(o.join(`
`).length)r=r.replace(`{{${n}}}`,`//-----${n} START-----//
${o.join(`
`)}
//----${n} FINISH----//`);else r=r.replace(`{{${n}}}`,"")}return r}var w=Object.create(null),N=new Map,St=0;function rt({template:i,bits:e}){let r=nt(i,e);if(w[r])return w[r];let{vertex:n,fragment:o}=Bt(i,e);return w[r]=ot(n,o,e),w[r]}function it({template:i,bits:e}){let r=nt(i,e);if(w[r])return w[r];return w[r]=ot(i.vertex,i.fragment,e),w[r]}function Bt(i,e){let r=e.map((c)=>c.vertex).filter((c)=>!!c),n=e.map((c)=>c.fragment).filter((c)=>!!c),o=j(r,i.vertex,!0);o=et(r,o);let u=j(n,i.fragment,!0);return{vertex:o,fragment:u}}function nt(i,e){return e.map((r)=>{if(!N.has(r))N.set(r,St++);return N.get(r)}).sort((r,n)=>r-n).join("-")+i.vertex+i.fragment}function ot(i,e,r){let n=k(i),o=k(e);return r.forEach((u)=>{R(u.vertex,n,u.name),R(u.fragment,o,u.name)}),{vertex:H(i,n),fragment:H(e,o)}}var st=`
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
`,at=`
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
`,ut=`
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
`,lt=`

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
`;var ct={name:"global-uniforms-bit",vertex:{header:`
        struct GlobalUniforms {
            uProjectionMatrix:mat3x3<f32>,
            uWorldTransformMatrix:mat3x3<f32>,
            uWorldColorAlpha: vec4<f32>,
            uResolution: vec2<f32>,
        }

        @group(0) @binding(0) var<uniform> globalUniforms : GlobalUniforms;
        `}};var ht={name:"global-uniforms-bit",vertex:{header:`
          uniform mat3 uProjectionMatrix;
          uniform mat3 uWorldTransformMatrix;
          uniform vec4 uWorldColorAlpha;
          uniform vec2 uResolution;
        `}};function gn({bits:i,name:e}){let r=rt({template:{fragment:at,vertex:st},bits:[ct,...i]});return Ue.from({name:e,vertex:{source:r.vertex,entryPoint:"main"},fragment:{source:r.fragment,entryPoint:"main"}})}function _n({bits:i,name:e}){return new Fe({name:e,...it({template:{vertex:ut,fragment:lt},bits:[ht,...i]})})}var xr={name:"color-bit",vertex:{header:`
            @in aColor: vec4<f32>;
        `,main:`
            vColor *= vec4<f32>(aColor.rgb * aColor.a, aColor.a);
        `}},gr={name:"color-bit",vertex:{header:`
            in vec4 aColor;
        `,main:`
            vColor *= vec4(aColor.rgb * aColor.a, aColor.a);
        `}};var F={};function yt(i){let e=[];if(i===1)e.push("@group(1) @binding(0) var textureSource1: texture_2d<f32>;"),e.push("@group(1) @binding(1) var textureSampler1: sampler;");else{let r=0;for(let n=0;n<i;n++)e.push(`@group(1) @binding(${r++}) var textureSource${n+1}: texture_2d<f32>;`),e.push(`@group(1) @binding(${r++}) var textureSampler${n+1}: sampler;`)}return e.join(`
`)}function At(i){let e=[];if(i===1)e.push("outColor = textureSampleGrad(textureSource1, textureSampler1, vUV, uvDx, uvDy);");else{e.push("switch vTextureId {");for(let r=0;r<i;r++){if(r===i-1)e.push("  default:{");else e.push(`  case ${r}:{`);e.push(`      outColor = textureSampleGrad(textureSource${r+1}, textureSampler${r+1}, vUV, uvDx, uvDy);`),e.push("      break;}")}e.push("}")}return e.join(`
`)}function _r(i){if(!F[i])F[i]={name:"texture-batch-bit",vertex:{header:`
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

                ${yt(i)}
            `,main:`
                var uvDx = dpdx(vUV);
                var uvDy = dpdy(vUV);

                ${At(i)}
            `}};return F[i]}var Q={};function wt(i){let e=[];for(let r=0;r<i;r++){if(r>0)e.push("else");if(r<i-1)e.push(`if(vTextureId < ${r}.5)`);e.push("{"),e.push(`	outColor = texture(uTextures[${r}], vUV);`),e.push("}")}return e.join(`
`)}function br(i){if(!Q[i])Q[i]={name:"texture-batch-bit",vertex:{header:`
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

                ${wt(i)}
            `}};return Q[i]}var bn={name:"round-pixels-bit",vertex:{header:`
            fn roundPixels(position: vec2<f32>, targetSize: vec2<f32>) -> vec2<f32>
            {
                return (floor(((position * 0.5 + 0.5) * targetSize) + 0.5) / targetSize) * 2.0 - 1.0;
            }
        `}},vn={name:"round-pixels-bit",vertex:{header:`
            vec2 roundPixels(vec2 position, vec2 targetSize)
            {
                return (floor(((position * 0.5 + 0.5) * targetSize) + 0.5) / targetSize) * 2.0 - 1.0;
            }
        `}};var ft={};function wr(i){let e=ft[i];if(e)return e;let r=new Int32Array(i);for(let n=0;n<i;n++)r[n]=n;return e=ft[i]=new fe({uTextures:{value:r,type:"i32",size:i}},{isStatic:!0}),e}class C extends Te{constructor(i){let e=_n({name:"batch",bits:[gr,br(i),vn]}),r=gn({name:"batch",bits:[xr,_r(i),bn]});super({glProgram:e,gpuProgram:r,resources:{batchSamplers:wr(i)}});this.maxTextures=i}}var z=null,dt=class i extends L{constructor(e){super(e);this.geometry=new E,this.name=i.extension.name,this.vertexSize=6,z??(z=new C(e.maxTextures)),this.shader=z}packAttributes(e,r,n,o,u){let c=u<<16|e.roundPixels&65535,a=e.transform,{a:f,b:m,c:_,d:p,tx:x,ty:S}=a,{positions:v,uvs:y}=e,{color:b,attributeOffset:s}=e,I=s+e.attributeSize;for(let d=s;d<I;d++){let g=d*2,B=v[g],W=v[g+1];r[o++]=f*B+_*W+x,r[o++]=p*W+m*B+S,r[o++]=y[g],r[o++]=y[g+1],n[o++]=b,n[o++]=c}}packQuadAttributes(e,r,n,o,u){let{texture:c,transform:a}=e,{a:f,b:m,c:_,d:p,tx:x,ty:S}=a,v=e.bounds,{maxX:y,minX:b,maxY:s,minY:I}=v,d=c.uvs,g=e.color,B=u<<16|e.roundPixels&65535;r[o+0]=f*b+_*I+x,r[o+1]=p*I+m*b+S,r[o+2]=d.x0,r[o+3]=d.y0,n[o+4]=g,n[o+5]=B,r[o+6]=f*y+_*I+x,r[o+7]=p*I+m*y+S,r[o+8]=d.x1,r[o+9]=d.y1,n[o+10]=g,n[o+11]=B,r[o+12]=f*y+_*s+x,r[o+13]=p*s+m*y+S,r[o+14]=d.x2,r[o+15]=d.y2,n[o+16]=g,n[o+17]=B,r[o+18]=f*b+_*s+x,r[o+19]=p*s+m*b+S,r[o+20]=d.x3,r[o+21]=d.y3,n[o+22]=g,n[o+23]=B}_updateMaxTextures(e){if(this.shader.maxTextures===e)return;z=new C(e),this.shader=z}destroy(){this.shader=null,super.destroy()}};dt.extension={type:[t.Batcher],name:"default"};var wn=dt;class me{constructor(i){this.items=Object.create(null);let{renderer:e,type:r,onUnload:n,priority:o,name:u}=i;this._renderer=e,e.gc.addResourceHash(this,"items",r,o??0),this._onUnload=n,this.name=u}add(i){if(this.items[i.uid])return!1;return this.items[i.uid]=i,i.once("unload",this.remove,this),i._gcLastUsed=this._renderer.gc.now,!0}remove(i,...e){if(!this.items[i.uid])return;let r=i._gpuData[this._renderer.uid];if(!r)return;this._onUnload?.(i,...e),i.off("unload",this.remove,this),r.destroy(),i._gpuData[this._renderer.uid]=null,this.items[i.uid]=null}removeAll(...i){Object.values(this.items).forEach((e)=>e&&this.remove(e,...i))}destroy(...i){this.removeAll(...i),this.items=Object.create(null),this._renderer=null,this._onUnload=null}}function Zn(i,e,r){let n=(i>>24&255)/255;e[r++]=(i&255)/255*n,e[r++]=(i>>8&255)/255*n,e[r++]=(i>>16&255)/255*n,e[r++]=n}class jt{constructor(){this.batcherName="default",this.topology="triangle-list",this.attributeSize=4,this.indexSize=6,this.packAsQuad=!0,this.roundPixels=0,this._attributeStart=0,this._batcher=null,this._batch=null}get blendMode(){return this.renderable.groupBlendMode}get color(){return this.renderable.groupColorAlpha}reset(){this.renderable=null,this.texture=null,this._batcher=null,this._batch=null,this.bounds=null}destroy(){this.reset()}}
export{gn,_n,xr,gr,_r,br,bn,vn,jt,Xn,ae,vr,wr,wn,Zn,me};
