import{t,f,c,l,Q,u,se,Ge,Fe,Ue,Me,he,fe,Pt}from"./index-cjwpyhty.js";import{Nn}from"./index-h5mkz8gv.js";import{Yn}from"./index-09259whj.js";import{j}from"./index-y4c1zr4x.js";var R=new c;function y(e,r){r.clear();let i=r.matrix;for(let n=0;n<e.length;n++){let s=e[n];if(s.globalDisplayStatus<7)continue;let o=s.renderGroup??s.parentRenderGroup;if(o?.isCachedAsTexture)r.matrix=R.copyFrom(o.textureOffsetInverseTransform).append(s.worldTransform);else if(o?._parentCacheAsTextureRenderGroup)r.matrix=R.copyFrom(o._parentCacheAsTextureRenderGroup.inverseWorldTransform).append(s.groupTransform);else r.matrix=s.worldTransform;r.addBounds(s.bounds)}return r.matrix=i,r}function C(e){return typeof e.getCanvasFilterString==="function"}class B{constructor(){this.skip=!1,this.useClip=!1,this.filters=null,this.container=null,this.bounds=new Q,this.cssFilterString=""}}class S{constructor(e){this._filterStack=[],this._filterStackIndex=0,this._savedStates=[],this._alphaMultiplier=1,this._warnedFilterTypes=new Set,this.renderer=e}push(e){let r=this._pushFilterFrame(),i=e.filterEffect.filters;if(r.skip=!1,r.useClip=!1,r.filters=i,r.container=e.container,r.cssFilterString="",i.every((p)=>!p.enabled)){r.skip=!0;return}let n=[],s=1;for(let p of i){if(!p.enabled)continue;if(!C(p)){this._warnUnsupportedFilter(p);continue}let d=p.getCanvasFilterString();if(d===null){this._warnUnsupportedFilter(p);continue}if(d)n.push(d)}if(n.length===0&&s===1){r.skip=!0;return}r.cssFilterString=n.join(" "),this._calculateFilterArea(e,r.bounds),r.useClip=!!e.filterEffect.filterArea;let o=this.renderer.canvasContext.activeContext,a=o.filter||"none";if(this._savedStates.push({filter:a,alphaMultiplier:this._alphaMultiplier}),r.useClip&&Number.isFinite(r.bounds.width)&&Number.isFinite(r.bounds.height)&&r.bounds.width>0&&r.bounds.height>0){let p=this.renderer.canvasContext.activeResolution||1;o.save(),o.setTransform(1,0,0,1,0,0),o.beginPath(),o.rect(r.bounds.x*p,r.bounds.y*p,r.bounds.width*p,r.bounds.height*p),o.clip()}else r.useClip=!1;if(s!==1)this._alphaMultiplier*=s;if(r.cssFilterString)o.filter=a!=="none"?`${a} ${r.cssFilterString}`:r.cssFilterString}pop(){let e=this._popFilterFrame();if(e.skip)return;let r=this._savedStates.pop();if(!r)return;let i=this.renderer.canvasContext.activeContext;if(e.useClip)i.restore();else i.filter=r.filter;this._alphaMultiplier=r.alphaMultiplier}generateFilteredTexture({texture:e,filters:r}){if(!r?.length||r.every((g)=>!g.enabled))return e;let i=[],n=1;for(let g of r){if(!g.enabled)continue;if(!C(g)){this._warnUnsupportedFilter(g);continue}let _=g.getCanvasFilterString();if(_===null){this._warnUnsupportedFilter(g);continue}if(_)i.push(_)}if(i.length===0&&n===1)return e;let s=j.getCanvasSource(e);if(!s)return e;let o=e.frame,a=e.source._resolution??e.source.resolution??1,{width:p,height:d}=o,x=Ge.getOptimalCanvasAndContext(p,d,a),{canvas:m,context:h}=x;if(h.setTransform(1,0,0,1,0,0),h.clearRect(0,0,m.width,m.height),i.length)h.filter=i.join(" ");if(n!==1)h.globalAlpha=n;let T=o.x*a,b=o.y*a,F=p*a,v=d*a;return h.drawImage(s,T,b,F,v,0,0,F,v),h.filter="none",h.globalAlpha=1,Yn(m,p,d,a)}_calculateFilterArea(e,r){if(e.renderables)y(e.renderables,r);else if(e.filterEffect.filterArea)r.clear(),r.addRect(e.filterEffect.filterArea),r.applyMatrix(e.container.worldTransform);else e.container.getFastGlobalBounds(!0,r);if(e.container){let n=(e.container.renderGroup||e.container.parentRenderGroup)?.cacheToLocalTransform;if(n)r.applyMatrix(n)}}_warnUnsupportedFilter(e){let r=e?.constructor?.name||"Filter";if(this._warnedFilterTypes.has(r))return;this._warnedFilterTypes.add(r),console.warn(`CanvasRenderer: filter "${r}" is not supported in Canvas2D and will be skipped.`)}get alphaMultiplier(){return this._alphaMultiplier}_pushFilterFrame(){let e=this._filterStack[this._filterStackIndex];if(!e)e=this._filterStack[this._filterStackIndex]=new B;return this._filterStackIndex++,e}_popFilterFrame(){if(this._filterStackIndex<=0)return this._filterStack[0];return this._filterStackIndex--,this._filterStack[this._filterStackIndex]}destroy(){this._filterStack=null,this._savedStates=null,this._warnedFilterTypes=null,this._alphaMultiplier=1}}S.extension={type:[t.CanvasSystem],name:"filter"};class w{constructor(e){this._renderer=e}push(e,r,i){this._renderer.renderPipes.batch.break(i),i.add({renderPipeId:"filter",canBundle:!1,action:"pushFilter",container:r,filterEffect:e})}pop(e,r,i){this._renderer.renderPipes.batch.break(i),i.add({renderPipeId:"filter",action:"popFilter",canBundle:!1})}execute(e){if(e.action==="pushFilter")this._renderer.filter.push(e);else if(e.action==="popFilter")this._renderer.filter.pop()}destroy(){this._renderer=null}}w.extension={type:[t.WebGLPipes,t.WebGPUPipes,t.CanvasPipes],name:"filter"};var I=`in vec2 aPosition;
out vec2 vTextureCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition( void )
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0*uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;

    return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord( void )
{
    return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void)
{
    gl_Position = filterVertexPosition();
    vTextureCoord = filterTextureCoord();
}
`;var M=`in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
void main() {
    finalColor = texture(uTexture, vTextureCoord);
}
`;var P=`struct GlobalFilterUniforms {
  uInputSize: vec4<f32>,
  uInputPixel: vec4<f32>,
  uInputClamp: vec4<f32>,
  uOutputFrame: vec4<f32>,
  uGlobalFrame: vec4<f32>,
  uOutputTexture: vec4<f32>,
};

@group(0) @binding(0) var <uniform> gfu: GlobalFilterUniforms;
@group(0) @binding(1) var uTexture: texture_2d<f32>;
@group(0) @binding(2) var uSampler: sampler;

struct VSOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>
};

fn filterVertexPosition(aPosition: vec2<f32>) -> vec4<f32>
{
    var position = aPosition * gfu.uOutputFrame.zw + gfu.uOutputFrame.xy;

    position.x = position.x * (2.0 / gfu.uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * gfu.uOutputTexture.z / gfu.uOutputTexture.y) - gfu.uOutputTexture.z;

    return vec4(position, 0.0, 1.0);
}

fn filterTextureCoord(aPosition: vec2<f32>) -> vec2<f32>
{
    return aPosition * (gfu.uOutputFrame.zw * gfu.uInputSize.zw);
}

@vertex
fn mainVertex(
  @location(0) aPosition: vec2<f32>,
) -> VSOutput {
  return VSOutput(
   filterVertexPosition(aPosition),
   filterTextureCoord(aPosition)
  );
}

@fragment
fn mainFragment(
  @location(0) uv: vec2<f32>,
) -> @location(0) vec4<f32> {
    return textureSample(uTexture, uSampler, uv);
}
`;class G extends Nn{constructor(){let e=Ue.from({vertex:{source:P,entryPoint:"mainVertex"},fragment:{source:P,entryPoint:"mainFragment"},name:"passthrough-filter"}),r=Fe.from({vertex:I,fragment:M,name:"passthrough-filter"});super({gpuProgram:e,glProgram:r})}}var A=new Pt({attributes:{aPosition:{buffer:new Float32Array([0,0,1,0,1,1,0,1]),format:"float32x2",stride:8,offset:0}},indexBuffer:new Uint32Array([0,1,2,0,2,3])});class O{constructor(){this.skip=!1,this.inputTexture=null,this.backTexture=null,this.filters=null,this.bounds=new Q,this.container=null,this.blendRequired=!1,this.outputRenderSurface=null,this.firstEnabledIndex=-1,this.lastEnabledIndex=-1}}class k{constructor(e){this._filterStackIndex=0,this._filterStack=[],this._filterGlobalUniforms=new fe({uInputSize:{value:new Float32Array(4),type:"vec4<f32>"},uInputPixel:{value:new Float32Array(4),type:"vec4<f32>"},uInputClamp:{value:new Float32Array(4),type:"vec4<f32>"},uOutputFrame:{value:new Float32Array(4),type:"vec4<f32>"},uGlobalFrame:{value:new Float32Array(4),type:"vec4<f32>"},uOutputTexture:{value:new Float32Array(4),type:"vec4<f32>"}}),this._globalFilterBindGroup=new Me({}),this.renderer=e}init(){se.on("evict",this._unbindPassTextures,this)}get activeBackTexture(){return this._activeFilterData?.backTexture}push(e){let r=this.renderer,i=e.filterEffect.filters,n=this._pushFilterData();n.skip=!1,n.filters=i,n.container=e.container,n.outputRenderSurface=r.renderTarget.renderSurface;let s=r.renderTarget.renderTarget.colorTexture.source,{resolution:o,antialias:a}=s;if(i.every((x)=>!x.enabled)){n.skip=!0;return}let p=n.bounds;if(this._calculateFilterArea(e,p),this._calculateFilterBounds(n,r.renderTarget.rootViewPort,a,o,1),n.skip)return;let d=this._getPreviousFilterData();this._setupFilterTextures(n,p,r,d)}generateFilteredTexture({texture:e,filters:r}){if(r.every((x)=>!x.enabled))return e;let i=this._pushFilterData();this._activeFilterData=i,i.skip=!1,i.filters=r;let n=e.source,{resolution:s,antialias:o}=n,a=i.bounds;if(a.clear(),a.addRect(e.frame),this._calculateFilterBounds(i,a.rectangle,o,s,0),i.skip)return this._popFilterData(),e;i.outputRenderSurface=se.getOptimalTexture({width:a.width,height:a.height,resolution:i.resolution,antialias:i.antialias}),i.backTexture=u.EMPTY,i.inputTexture=e,this.renderer.renderTarget.finishRenderPass(),this._applyFiltersToTexture(i,!0);let d=i.outputRenderSurface;return d.source.alphaMode="premultiplied-alpha",this._popFilterData(),d}pop(){let e=this.renderer,r=this._popFilterData();if(r.skip)return;if(e.globalUniforms.pop(),e.renderTarget.finishRenderPass(),this._activeFilterData=r,this._applyFiltersToTexture(r,!1),r.blendRequired)se.returnTexture(r.backTexture);se.returnTexture(r.inputTexture)}getBackTexture(e,r,i){let{_resolution:n,format:s}=e.colorTexture.source,o=se.getOptimalTexture({width:r.width,height:r.height,resolution:n,format:s});return this._copyBackTexture(e,o,r,i)}_copyBackTexture(e,r,i,n){let s=r.source._resolution,{minX:o,minY:a}=i;if(n)o-=n.minX,a-=n.minY;o=Math.floor(o*s+0.000001),a=Math.floor(a*s+0.000001);let p=Math.min(Math.ceil(i.width*s),r.source.pixelWidth),d=Math.min(Math.ceil(i.height*s),r.source.pixelHeight);return this.renderer.renderTarget.copyToTexture(e,r,{x:o,y:a},{width:p,height:d},{x:0,y:0}),r}applyFilter(e,r,i,n){let s=this.renderer,o=this._activeFilterData,p=o.outputRenderSurface===i,d=this._findClosestFilterData(),x=d?d.inputTexture.source._resolution:s.renderTarget.rootRenderTarget.colorTexture.source._resolution,m=0,h=0;if(p&&d)m=d.bounds.minX,h=d.bounds.minY;this._updateFilterUniforms(r,i,o,m,h,x,p,n);let T=e.enabled?e:this._getPassthroughFilter();this._setupBindGroupsAndRender(T,r,s)}calculateSpriteMatrix(e,r){let i=this._activeFilterData,n=e.set(i.inputTexture._source.width,0,0,i.inputTexture._source.height,i.bounds.minX,i.bounds.minY),s=r.worldTransform.copyTo(c.shared),o=r.renderGroup||r.parentRenderGroup;if(o&&o.cacheToLocalTransform)s.prepend(o.cacheToLocalTransform);return s.invert(),n.prepend(s),n.scale(1/r.texture.orig.width,1/r.texture.orig.height),n.translate(r.anchor.x,r.anchor.y),n}destroy(){this._passthroughFilter?.destroy(!0),this._passthroughFilter=null,se.off("evict",this._unbindPassTextures,this),this._globalFilterBindGroup.destroy()}_unbindPassTextures(){let e=this._globalFilterBindGroup;e.setResource(u.EMPTY.source,1),e.setResource(u.EMPTY.source.style,2),e.setResource(u.EMPTY.source,3)}_getPassthroughFilter(){return this._passthroughFilter??(this._passthroughFilter=new G),this._passthroughFilter}_setupBindGroupsAndRender(e,r,i){if(i.renderPipes.uniformBatch){let n=i.renderPipes.uniformBatch.getUboResource(this._filterGlobalUniforms);this._globalFilterBindGroup.setResource(n,0)}else this._globalFilterBindGroup.setResource(this._filterGlobalUniforms,0);if(this._globalFilterBindGroup.setResource(r.source,1),this._globalFilterBindGroup.setResource(r.source.style,2),e.groups[0]=this._globalFilterBindGroup,i.encoder.draw({geometry:A,shader:e,state:e._state,topology:"triangle-list"}),i.type===he.WEBGL)i.renderTarget.finishRenderPass()}_setupFilterTextures(e,r,i,n){if(e.backTexture=u.EMPTY,e.inputTexture=se.getOptimalTexture({width:r.width,height:r.height,resolution:e.resolution,antialias:e.antialias}),e.blendRequired){i.renderTarget.finishRenderPass();let s=i.renderTarget.getRenderTarget(e.outputRenderSurface),o=s.colorTexture.source,a=se.getAlignedTexture(e.inputTexture,o._resolution,o.format);e.backTexture=this._copyBackTexture(s,a,r,n?.bounds)}i.renderTarget.bind({target:e.inputTexture,clear:!0}),i.globalUniforms.push({offset:r})}_updateFilterUniforms(e,r,i,n,s,o,a,p){let d=this._filterGlobalUniforms.uniforms,{uOutputFrame:x,uInputSize:m,uInputPixel:h,uInputClamp:T,uGlobalFrame:b,uOutputTexture:F}=d;if(a)x[0]=i.bounds.minX-n,x[1]=i.bounds.minY-s;else x[0]=0,x[1]=0;x[2]=e.frame.width,x[3]=e.frame.height,m[0]=e.source.width,m[1]=e.source.height,m[2]=1/m[0],m[3]=1/m[1],h[0]=e.source.pixelWidth,h[1]=e.source.pixelHeight,h[2]=1/h[0],h[3]=1/h[1],T[0]=0.5*h[2],T[1]=0.5*h[3],T[2]=e.frame.width*m[2]-0.5*h[2],T[3]=e.frame.height*m[3]-0.5*h[3];let v=this.renderer.renderTarget.rootRenderTarget.colorTexture;if(b[0]=n*o,b[1]=s*o,b[2]=v.source.width*o,b[3]=v.source.height*o,r instanceof u)r.source.resource=null;let g=this.renderer.renderTarget.getRenderTarget(r);if(this.renderer.renderTarget.bind({target:r,clear:!!p}),r instanceof u)F[0]=r.frame.width,F[1]=r.frame.height;else F[0]=g.width,F[1]=g.height;F[2]=g.isRoot?-1:1,this._filterGlobalUniforms.update()}_findClosestFilterData(){for(let e=this._filterStackIndex-1;e>=0;e--){let r=this._filterStack[e];if(!r.skip)return r}return null}_calculateFilterArea(e,r){if(e.renderables)y(e.renderables,r);else if(e.filterEffect.filterArea)r.clear(),r.addRect(e.filterEffect.filterArea),r.applyMatrix(e.container.worldTransform);else e.container.getFastGlobalBounds(!0,r);if(e.container){let n=(e.container.renderGroup||e.container.parentRenderGroup).cacheToLocalTransform;if(n)r.applyMatrix(n)}}_applyFiltersToTexture(e,r){let{inputTexture:i,bounds:n,filters:s,firstEnabledIndex:o,lastEnabledIndex:a}=e;if(this._globalFilterBindGroup.setResource(i.source.style,2),this._globalFilterBindGroup.setResource(e.backTexture.source,3),o===a)s[o].apply(this,i,e.outputRenderSurface,r);else{let p=e.inputTexture,d=se.getOptimalTexture({width:n.width,height:n.height,resolution:p.source._resolution}),x=d;for(let m=o;m<a;m++){let h=s[m];if(!h.enabled)continue;h.apply(this,p,x,!0);let T=p;p=x,x=T}s[a].apply(this,p,e.outputRenderSurface,r),se.returnTexture(d)}}_calculateFilterBounds(e,r,i,n,s){let o=this.renderer,{bounds:a,filters:p}=e,d=1/0,x=0,m=!0,h=!1,T=!1,b=!0,F=-1,v=-1;for(let g=0;g<p.length;g++){let _=p[g];if(!_.enabled)continue;if(F===-1)F=g;if(v=g,d=Math.min(d,_.resolution==="inherit"?n:_.resolution),x+=_.padding,_.antialias==="off")m=!1;else if(_.antialias==="inherit")m&&(m=i);if(!_.clipToViewport)b=!1;if(!(_.compatibleRenderers&o.type)){T=!1;break}if(_.blendRequired&&!(o.backBuffer?.useBackBuffer??!0)){l("Blend filter requires backBuffer on WebGL renderer to be enabled. Set `useBackBuffer: true` in the renderer options."),T=!1;break}T=!0,h||(h=_.blendRequired)}if(!T){e.skip=!0;return}if(b)a.fitBounds(0,r.width/n,0,r.height/n);if(a.scale(d).ceil().scale(1/d).pad((x|0)*s),!a.isPositive){e.skip=!0;return}e.antialias=m,e.resolution=d,e.blendRequired=h,e.firstEnabledIndex=F,e.lastEnabledIndex=v}_popFilterData(){return this._filterStackIndex--,this._filterStack[this._filterStackIndex]}_getPreviousFilterData(){for(let e=this._filterStackIndex-2;e>=0;e--){let r=this._filterStack[e];if(!r.skip)return r}return null}_pushFilterData(){let e=this._filterStack[this._filterStackIndex];if(!e)e=this._filterStack[this._filterStackIndex]=new O;return this._filterStackIndex++,e}}k.extension={type:[t.WebGLSystem,t.WebGPUSystem],name:"filter"};f.add(k,S);f.add(w);
