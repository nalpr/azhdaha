import{t,h,a,o,V,p,Z,Be,Pe,De,ze,ae,le,_t}from"./index-j7zmgcx1.js";import{_n}from"./index-etehccrq.js";import{zn}from"./index-bwd1vtpk.js";import{A}from"./index-4xcaxf2s.js";var R=new a;function y(e,r){r.clear();let i=r.matrix;for(let n=0;n<e.length;n++){let l=e[n];if(l.globalDisplayStatus<7)continue;let s=l.renderGroup??l.parentRenderGroup;if(s?.isCachedAsTexture)r.matrix=R.copyFrom(s.textureOffsetInverseTransform).append(l.worldTransform);else if(s?._parentCacheAsTextureRenderGroup)r.matrix=R.copyFrom(s._parentCacheAsTextureRenderGroup.inverseWorldTransform).append(l.groupTransform);else r.matrix=l.worldTransform;r.addBounds(l.bounds)}return r.matrix=i,r}function C(e){return typeof e.getCanvasFilterString==="function"}class B{constructor(){this.skip=!1,this.useClip=!1,this.filters=null,this.container=null,this.bounds=new V,this.cssFilterString=""}}class S{constructor(e){this._filterStack=[],this._filterStackIndex=0,this._savedStates=[],this._alphaMultiplier=1,this._warnedFilterTypes=new Set,this.renderer=e}push(e){let r=this._pushFilterFrame(),i=e.filterEffect.filters;if(r.skip=!1,r.useClip=!1,r.filters=i,r.container=e.container,r.cssFilterString="",i.every((c)=>!c.enabled)){r.skip=!0;return}let n=[],l=1;for(let c of i){if(!c.enabled)continue;if(!C(c)){this._warnUnsupportedFilter(c);continue}let f=c.getCanvasFilterString();if(f===null){this._warnUnsupportedFilter(c);continue}if(f)n.push(f)}if(n.length===0&&l===1){r.skip=!0;return}r.cssFilterString=n.join(" "),this._calculateFilterArea(e,r.bounds),r.useClip=!!e.filterEffect.filterArea;let s=this.renderer.canvasContext.activeContext,u=s.filter||"none";if(this._savedStates.push({filter:u,alphaMultiplier:this._alphaMultiplier}),r.useClip&&Number.isFinite(r.bounds.width)&&Number.isFinite(r.bounds.height)&&r.bounds.width>0&&r.bounds.height>0){let c=this.renderer.canvasContext.activeResolution||1;s.save(),s.setTransform(1,0,0,1,0,0),s.beginPath(),s.rect(r.bounds.x*c,r.bounds.y*c,r.bounds.width*c,r.bounds.height*c),s.clip()}else r.useClip=!1;if(l!==1)this._alphaMultiplier*=l;if(r.cssFilterString)s.filter=u!=="none"?`${u} ${r.cssFilterString}`:r.cssFilterString}pop(){let e=this._popFilterFrame();if(e.skip)return;let r=this._savedStates.pop();if(!r)return;let i=this.renderer.canvasContext.activeContext;if(e.useClip)i.restore();else i.filter=r.filter;this._alphaMultiplier=r.alphaMultiplier}generateFilteredTexture({texture:e,filters:r}){if(!r?.length||r.every((g)=>!g.enabled))return e;let i=[],n=1;for(let g of r){if(!g.enabled)continue;if(!C(g)){this._warnUnsupportedFilter(g);continue}let _=g.getCanvasFilterString();if(_===null){this._warnUnsupportedFilter(g);continue}if(_)i.push(_)}if(i.length===0&&n===1)return e;let l=A.getCanvasSource(e);if(!l)return e;let s=e.frame,u=e.source._resolution??e.source.resolution??1,{width:c,height:f}=s,x=Be.getOptimalCanvasAndContext(c,f,u),{canvas:m,context:d}=x;if(d.setTransform(1,0,0,1,0,0),d.clearRect(0,0,m.width,m.height),i.length)d.filter=i.join(" ");if(n!==1)d.globalAlpha=n;let T=s.x*u,b=s.y*u,F=c*u,v=f*u;return d.drawImage(l,T,b,F,v,0,0,F,v),d.filter="none",d.globalAlpha=1,zn(m,c,f,u)}_calculateFilterArea(e,r){if(e.renderables)y(e.renderables,r);else if(e.filterEffect.filterArea)r.clear(),r.addRect(e.filterEffect.filterArea),r.applyMatrix(e.container.worldTransform);else e.container.getFastGlobalBounds(!0,r);if(e.container){let n=(e.container.renderGroup||e.container.parentRenderGroup)?.cacheToLocalTransform;if(n)r.applyMatrix(n)}}_warnUnsupportedFilter(e){let r=e?.constructor?.name||"Filter";if(this._warnedFilterTypes.has(r))return;this._warnedFilterTypes.add(r),console.warn(`CanvasRenderer: filter "${r}" is not supported in Canvas2D and will be skipped.`)}get alphaMultiplier(){return this._alphaMultiplier}_pushFilterFrame(){let e=this._filterStack[this._filterStackIndex];if(!e)e=this._filterStack[this._filterStackIndex]=new B;return this._filterStackIndex++,e}_popFilterFrame(){if(this._filterStackIndex<=0)return this._filterStack[0];return this._filterStackIndex--,this._filterStack[this._filterStackIndex]}destroy(){this._filterStack=null,this._savedStates=null,this._warnedFilterTypes=null,this._alphaMultiplier=1}}S.extension={type:[t.CanvasSystem],name:"filter"};class w{constructor(e){this._renderer=e}push(e,r,i){this._renderer.renderPipes.batch.break(i),i.add({renderPipeId:"filter",canBundle:!1,action:"pushFilter",container:r,filterEffect:e})}pop(e,r,i){this._renderer.renderPipes.batch.break(i),i.add({renderPipeId:"filter",action:"popFilter",canBundle:!1})}execute(e){if(e.action==="pushFilter")this._renderer.filter.push(e);else if(e.action==="popFilter")this._renderer.filter.pop()}destroy(){this._renderer=null}}w.extension={type:[t.WebGLPipes,t.WebGPUPipes,t.CanvasPipes],name:"filter"};var I=`in vec2 aPosition;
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
`;class G extends _n{constructor(){let e=De.from({vertex:{source:P,entryPoint:"mainVertex"},fragment:{source:P,entryPoint:"mainFragment"},name:"passthrough-filter"}),r=Pe.from({vertex:I,fragment:M,name:"passthrough-filter"});super({gpuProgram:e,glProgram:r})}}var E=new _t({attributes:{aPosition:{buffer:new Float32Array([0,0,1,0,1,1,0,1]),format:"float32x2",stride:8,offset:0}},indexBuffer:new Uint32Array([0,1,2,0,2,3])});class O{constructor(){this.skip=!1,this.inputTexture=null,this.backTexture=null,this.filters=null,this.bounds=new V,this.container=null,this.blendRequired=!1,this.outputRenderSurface=null,this.firstEnabledIndex=-1,this.lastEnabledIndex=-1}}class k{constructor(e){this._filterStackIndex=0,this._filterStack=[],this._filterGlobalUniforms=new le({uInputSize:{value:new Float32Array(4),type:"vec4<f32>"},uInputPixel:{value:new Float32Array(4),type:"vec4<f32>"},uInputClamp:{value:new Float32Array(4),type:"vec4<f32>"},uOutputFrame:{value:new Float32Array(4),type:"vec4<f32>"},uGlobalFrame:{value:new Float32Array(4),type:"vec4<f32>"},uOutputTexture:{value:new Float32Array(4),type:"vec4<f32>"}}),this._globalFilterBindGroup=new ze({}),this.renderer=e}init(){Z.on("evict",this._unbindPassTextures,this)}get activeBackTexture(){return this._activeFilterData?.backTexture}push(e){let r=this.renderer,i=e.filterEffect.filters,n=this._pushFilterData();n.skip=!1,n.filters=i,n.container=e.container,n.outputRenderSurface=r.renderTarget.renderSurface;let l=r.renderTarget.renderTarget.colorTexture.source,{resolution:s,antialias:u}=l;if(i.every((x)=>!x.enabled)){n.skip=!0;return}let c=n.bounds;if(this._calculateFilterArea(e,c),this._calculateFilterBounds(n,r.renderTarget.rootViewPort,u,s,1),n.skip)return;let f=this._getPreviousFilterData();this._setupFilterTextures(n,c,r,f)}generateFilteredTexture({texture:e,filters:r}){if(r.every((x)=>!x.enabled))return e;let i=this._pushFilterData();this._activeFilterData=i,i.skip=!1,i.filters=r;let n=e.source,{resolution:l,antialias:s}=n,u=i.bounds;if(u.clear(),u.addRect(e.frame),this._calculateFilterBounds(i,u.rectangle,s,l,0),i.skip)return this._popFilterData(),e;i.outputRenderSurface=Z.getOptimalTexture({width:u.width,height:u.height,resolution:i.resolution,antialias:i.antialias}),i.backTexture=p.EMPTY,i.inputTexture=e,this.renderer.renderTarget.finishRenderPass(),this._applyFiltersToTexture(i,!0);let f=i.outputRenderSurface;return f.source.alphaMode="premultiplied-alpha",this._popFilterData(),f}pop(){let e=this.renderer,r=this._popFilterData();if(r.skip)return;if(e.globalUniforms.pop(),e.renderTarget.finishRenderPass(),this._activeFilterData=r,this._applyFiltersToTexture(r,!1),r.blendRequired)Z.returnTexture(r.backTexture);Z.returnTexture(r.inputTexture)}getBackTexture(e,r,i){let{_resolution:n,format:l}=e.colorTexture.source,s=Z.getOptimalTexture({width:r.width,height:r.height,resolution:n,format:l});return this._copyBackTexture(e,s,r,i)}_copyBackTexture(e,r,i,n){let l=r.source._resolution,{minX:s,minY:u}=i;if(n)s-=n.minX,u-=n.minY;s=Math.floor(s*l+0.000001),u=Math.floor(u*l+0.000001);let c=Math.min(Math.ceil(i.width*l),r.source.pixelWidth),f=Math.min(Math.ceil(i.height*l),r.source.pixelHeight);return this.renderer.renderTarget.copyToTexture(e,r,{x:s,y:u},{width:c,height:f},{x:0,y:0}),r}applyFilter(e,r,i,n){let l=this.renderer,s=this._activeFilterData,c=s.outputRenderSurface===i,f=this._findClosestFilterData(),x=f?f.inputTexture.source._resolution:l.renderTarget.rootRenderTarget.colorTexture.source._resolution,m=0,d=0;if(c&&f)m=f.bounds.minX,d=f.bounds.minY;this._updateFilterUniforms(r,i,s,m,d,x,c,n);let T=e.enabled?e:this._getPassthroughFilter();this._setupBindGroupsAndRender(T,r,l)}calculateSpriteMatrix(e,r){let i=this._activeFilterData,n=e.set(i.inputTexture._source.width,0,0,i.inputTexture._source.height,i.bounds.minX,i.bounds.minY),l=r.worldTransform.copyTo(a.shared),s=r.renderGroup||r.parentRenderGroup;if(s&&s.cacheToLocalTransform)l.prepend(s.cacheToLocalTransform);return l.invert(),n.prepend(l),n.scale(1/r.texture.orig.width,1/r.texture.orig.height),n.translate(r.anchor.x,r.anchor.y),n}destroy(){this._passthroughFilter?.destroy(!0),this._passthroughFilter=null,Z.off("evict",this._unbindPassTextures,this),this._globalFilterBindGroup.destroy()}_unbindPassTextures(){let e=this._globalFilterBindGroup;e.setResource(p.EMPTY.source,1),e.setResource(p.EMPTY.source.style,2),e.setResource(p.EMPTY.source,3)}_getPassthroughFilter(){return this._passthroughFilter??(this._passthroughFilter=new G),this._passthroughFilter}_setupBindGroupsAndRender(e,r,i){if(i.renderPipes.uniformBatch){let n=i.renderPipes.uniformBatch.getUboResource(this._filterGlobalUniforms);this._globalFilterBindGroup.setResource(n,0)}else this._globalFilterBindGroup.setResource(this._filterGlobalUniforms,0);if(this._globalFilterBindGroup.setResource(r.source,1),this._globalFilterBindGroup.setResource(r.source.style,2),e.groups[0]=this._globalFilterBindGroup,i.encoder.draw({geometry:E,shader:e,state:e._state,topology:"triangle-list"}),i.type===ae.WEBGL)i.renderTarget.finishRenderPass()}_setupFilterTextures(e,r,i,n){if(e.backTexture=p.EMPTY,e.inputTexture=Z.getOptimalTexture({width:r.width,height:r.height,resolution:e.resolution,antialias:e.antialias}),e.blendRequired){i.renderTarget.finishRenderPass();let l=i.renderTarget.getRenderTarget(e.outputRenderSurface),s=l.colorTexture.source,u=Z.getAlignedTexture(e.inputTexture,s._resolution,s.format);e.backTexture=this._copyBackTexture(l,u,r,n?.bounds)}i.renderTarget.bind({target:e.inputTexture,clear:!0}),i.globalUniforms.push({offset:r})}_updateFilterUniforms(e,r,i,n,l,s,u,c){let f=this._filterGlobalUniforms.uniforms,{uOutputFrame:x,uInputSize:m,uInputPixel:d,uInputClamp:T,uGlobalFrame:b,uOutputTexture:F}=f;if(u)x[0]=i.bounds.minX-n,x[1]=i.bounds.minY-l;else x[0]=0,x[1]=0;x[2]=e.frame.width,x[3]=e.frame.height,m[0]=e.source.width,m[1]=e.source.height,m[2]=1/m[0],m[3]=1/m[1],d[0]=e.source.pixelWidth,d[1]=e.source.pixelHeight,d[2]=1/d[0],d[3]=1/d[1],T[0]=0.5*d[2],T[1]=0.5*d[3],T[2]=e.frame.width*m[2]-0.5*d[2],T[3]=e.frame.height*m[3]-0.5*d[3];let v=this.renderer.renderTarget.rootRenderTarget.colorTexture;if(b[0]=n*s,b[1]=l*s,b[2]=v.source.width*s,b[3]=v.source.height*s,r instanceof p)r.source.resource=null;let g=this.renderer.renderTarget.getRenderTarget(r);if(this.renderer.renderTarget.bind({target:r,clear:!!c}),r instanceof p)F[0]=r.frame.width,F[1]=r.frame.height;else F[0]=g.width,F[1]=g.height;F[2]=g.isRoot?-1:1,this._filterGlobalUniforms.update()}_findClosestFilterData(){for(let e=this._filterStackIndex-1;e>=0;e--){let r=this._filterStack[e];if(!r.skip)return r}return null}_calculateFilterArea(e,r){if(e.renderables)y(e.renderables,r);else if(e.filterEffect.filterArea)r.clear(),r.addRect(e.filterEffect.filterArea),r.applyMatrix(e.container.worldTransform);else e.container.getFastGlobalBounds(!0,r);if(e.container){let n=(e.container.renderGroup||e.container.parentRenderGroup).cacheToLocalTransform;if(n)r.applyMatrix(n)}}_applyFiltersToTexture(e,r){let{inputTexture:i,bounds:n,filters:l,firstEnabledIndex:s,lastEnabledIndex:u}=e;if(this._globalFilterBindGroup.setResource(i.source.style,2),this._globalFilterBindGroup.setResource(e.backTexture.source,3),s===u)l[s].apply(this,i,e.outputRenderSurface,r);else{let c=e.inputTexture,f=Z.getOptimalTexture({width:n.width,height:n.height,resolution:c.source._resolution}),x=f;for(let m=s;m<u;m++){let d=l[m];if(!d.enabled)continue;d.apply(this,c,x,!0);let T=c;c=x,x=T}l[u].apply(this,c,e.outputRenderSurface,r),Z.returnTexture(f)}}_calculateFilterBounds(e,r,i,n,l){let s=this.renderer,{bounds:u,filters:c}=e,f=1/0,x=0,m=!0,d=!1,T=!1,b=!0,F=-1,v=-1;for(let g=0;g<c.length;g++){let _=c[g];if(!_.enabled)continue;if(F===-1)F=g;if(v=g,f=Math.min(f,_.resolution==="inherit"?n:_.resolution),x+=_.padding,_.antialias==="off")m=!1;else if(_.antialias==="inherit")m&&(m=i);if(!_.clipToViewport)b=!1;if(!(_.compatibleRenderers&s.type)){T=!1;break}if(_.blendRequired&&!(s.backBuffer?.useBackBuffer??!0)){o("Blend filter requires backBuffer on WebGL renderer to be enabled. Set `useBackBuffer: true` in the renderer options."),T=!1;break}T=!0,d||(d=_.blendRequired)}if(!T){e.skip=!0;return}if(b)u.fitBounds(0,r.width/n,0,r.height/n);if(u.scale(f).ceil().scale(1/f).pad((x|0)*l),!u.isPositive){e.skip=!0;return}e.antialias=m,e.resolution=f,e.blendRequired=d,e.firstEnabledIndex=F,e.lastEnabledIndex=v}_popFilterData(){return this._filterStackIndex--,this._filterStack[this._filterStackIndex]}_getPreviousFilterData(){for(let e=this._filterStackIndex-2;e>=0;e--){let r=this._filterStack[e];if(!r.skip)return r}return null}_pushFilterData(){let e=this._filterStack[this._filterStackIndex];if(!e)e=this._filterStack[this._filterStackIndex]=new O;return this._filterStackIndex++,e}}k.extension={type:[t.WebGLSystem,t.WebGPUSystem],name:"filter"};h.add(k,S);h.add(w);
