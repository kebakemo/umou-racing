"""Compile cached OSM + GSI extracts into the static Route 10 map. Metres, X east, Z south."""
from pre import *
from scipy.ndimage import median_filter
root=pathlib.Path(__file__).resolve().parents[2]/'js/tracks/r10'
def elements(f):return json.load(open(f))['elements']
def flags(route,indices,reverse=False):
    items=[]
    for j in indices:
        w=W[route[j if reverse else j+1][2]]
        t=w['tags'];forward=(w['nodes'].index(route[j][1])<w['nodes'].index(route[j+1][1]))!=reverse
        key='forward' if forward else 'backward'
        one=t.get('oneway')=='yes'
        count=int(t['lanes']) if one else int(t.get('lanes:'+key,int(t['lanes'])//2))
        turns=t.get('turn:lanes' if one else 'turn:lanes:'+key,'')
        items.append((count,int(t.get('maxspeed','50')),int('bridge' in t),int('tunnel' in t),turns))
    return items
fwd=flags(F,np.clip(np.searchsorted(S,s,side='right')-1,0,len(F)-2))
back=flags(U,np.clip(np.searchsorted(T,I*.5,side='right')-1,0,len(U)-2),True)
# Fill voids along the foreshore. Use portal and abutment heights instead of the hill or river bed.
valid=(h>0)&((s<20494)|(s>20968))
for i,x in enumerate(fwd):
    if x[2]:valid[i]=False
elev=np.interp(s,s[valid],h[valid])
elev=np.maximum(elev,np.interp(s,[0,8100,9400,10000,18400,18800,19500,20500,23805],[2,2,3,4,4,6,2,2,2]))
elev=gs(median_filter(elev,23),14)
for order in (range(1,len(s)),range(len(s)-2,-1,-1)):
    for i in order:elev[i]=min(elev[i],elev[i-order.step]+.072*abs(ds[i]-ds[i-order.step]))
elev=gs(elev,5)
# Use the carriageway median of DEM5A samples in central Aira.
# Fade out before the coarser DEM takes over. Do not bake buildings into the deck.
for lo,hi in [(3950,4920),(5120,5740)]:
    focus=(s>lo)&(s<hi)
    heights=np.stack([ht(c[focus]+d*norm[focus],15) for d in [-5,0,5]])
    heights[heights<=0]=np.nan
    fine=np.nanmedian(heights,axis=0)
    if not np.all(np.isfinite(fine)):raise ValueError("Check DEM5A coverage for Aira")
    fine=gs(median_filter(fine,11),10)
    blend=np.clip(np.minimum(s[focus]-lo,hi-s[focus])/155,0,1)
    elev[focus]+=(fine-elev[focus])*blend**2*(3-2*blend)
# Coordinates for all other geometry are relative to the same sampled section.
def near(p):
    d,j=tree.query(p)
    return int(j),float((p-c[j])@norm[j])
def index(p):return near(xy(p))[0]
names={};signals=[];crossings=[];arms=[];bridges={};lanes=[];ids=set()
for path in (F,U):
    for _,node,w in path:
        if node in ids:continue
        ids.add(node);n=N[node];tag=n.get('tags',{});j=index(n)
        if 'name' in tag:names.setdefault(tag['name'],j)
        if tag.get('highway')=='traffic_signals':signals.append(j)
        if tag.get('highway')=='crossing':crossings.append(j)
        if w and 'bridge:name' in W[w]['tags']:bridges.setdefault(W[w]['tags']['bridge:name'],j)
def unique(pts,sep):
    arr=[]
    for i in sorted(pts):
        if arr and i-arr[-1][-1]<sep:arr[-1].append(i)
        else:arr.append([i])
    return [round(np.mean(v)) for v in arr]
# Junction names are typically at the centre, stop signals on either side of it.
sig=[]
for i in signals:
    k=min(names.values(),key=lambda j:abs(i-j))
    sig.append(k if abs(i-k)<=17 else i)
sig=unique(sig,18)
cross=unique(crossings,4)
for way in elements('junctions'):
    t=way['tags'];typ=t.get('highway')
    if typ in ('footway','steps','construction','path','track','motorway_link','cycleway') or t.get('ref')=='10' and typ=='trunk':continue
    pts=np.array([xy(n) for n in way['geometry']])
    for k,v in enumerate(way['nodes']):
        if v not in ids:continue
        j=index(N[v])
        for step in [-1,1]:
            if not 0<=k+step<len(pts):continue
            path=[]
            for m in range(k+step,len(pts) if step>0 else -1,step):
                if way['nodes'][m] in ids:break
                path.append(pts[m])
                if np.linalg.norm(pts[m]-c[j])>50:break
            if not path:continue
            delta=path[-1]-pts[k];dist=np.linalg.norm(delta)
            if dist<3:continue
            direction=delta/dist
            if abs(direction@norm[j])<.28 and abs(s[j]-1525)>15:continue
            side=1 if direction@norm[j]>0 else -1
            width={'primary':10,'secondary':9,'tertiary':7.2,'service':4.2,'residential':5.2}.get(typ,6)
            arms.append([j,side,round(float(np.clip(direction@tan[j],-.86,.86)),3),width])
for i,(a,b) in enumerate(zip(fwd,back)):
    record=[a[0],b[0],a[1],a[2],a[3],a[4],b[4]]
    if not lanes or lanes[-1][1:]!=record:lanes.append([i,*record])
# Embed nearby OSM footprints. Only scenery uses simplified building heights.
build=[];shops=[];rail=[];parking=[];poles=[]
seen=set()
for region in ['aira','iso','kinkou']:
    for w in elements(region+'-bldg'):
        if w['id'] in seen:continue
        seen.add(w['id'])
        poly=np.array([xy(p) for p in w['geometry'][:-1]])
        if len(poly)<3:continue
        centroid=poly.mean(axis=0);j,off=near(centroid)
        if abs(off)>130 or np.linalg.norm(c[j]-centroid)>140:continue
        t=w['tags'];levels=t.get('building:levels','')
        area=abs(np.sum(poly[:,0]*np.roll(poly[:,1],1)-poly[:,1]*np.roll(poly[:,0],1)))*.5
        if area<14:continue
        floors=int(levels) if levels.isdigit() else (1 if area<45 or area>480 else 2+(w['id']%5 if s[j]>21300 else 0))
        build.append([j,min(15,floors),*np.round(poly,1).flatten().tolist()])
    for w in elements(region+'-poi'):
        t=w['tags']
        if not ('shop' in t or t.get('amenity') in ('fuel','restaurant','bank','fast_food','post_office','cafe','hospital','school','police','pharmacy','townhall')):continue
        p=xy(w.get('center',w));j,off=near(p)
        if abs(off)>78 or np.linalg.norm(c[j]-p)>82:continue
        shops.append([j,round(off,1),t['name'][:23]])
for w in elements('side'):
    if w['tags'].get('highway')=='street_lamp':poles.append(index(w))
    if w['tags'].get('amenity')=='parking' and 'geometry' in w:
        poly=np.array([xy(p) for p in w['geometry'][:-1]])
        if len(poly)>=3:parking.append([near(poly.mean(axis=0))[0],*np.round(poly,1).flatten().tolist()])
for w in elements('coast'):
    if w['tags'].get('name')!='JR日豊線':continue
    line=[]
    for q in w['geometry']:
        x,z=xy(q);j,off=near([x,z])
        if np.linalg.norm(c[j]-[x,z])<175:line.append([j,round(x,1),round(z,1)])
        elif line:
            if len(line)>1:rail.append(line)
            line=[]
    if len(line)>1:rail.append(line)
# Continuous terrain tiles, even where the route folds back on itself.
# Grade under the deck is deliberately cleared. Do not use the ground DEM as the driving surface.
tiles=set()
for x,z in np.floor(c[::28]/256).astype(int):
    tiles.update((x+i,z+j) for i in range(-4,5)for j in range(-4,5) if i*i+j*j<=20)
keys=sorted(tiles)
grid=np.array([[i,j]for j in range(17)for i in range(17)])
points=(np.array(keys)[:,None,:]*256+grid[None,:,:]*16).reshape(-1,2)
heights=np.nan_to_num(ht(points,12),nan=-4)
distances,ix=tree.query(points)
weight=np.clip((distances-24)/40,0,1)
level=elev[ix]-.55-distances*.035
local=level+(heights-level)*weight
# Coastline ways have water on their right. Sample the nearest oriented
# segment to cut the shore, including the narrow strip beside the railway.
shore=[];seaward=[]
for w in elements('coast'):
    if w['tags'].get('natural')!='coastline':continue
    line=np.array([xy(n) for n in w['geometry']])
    for a,b in zip(line,line[1:]):
        dx,dz=b-a
        length=math.hypot(dx,dz)
        if length<.1:continue
        n=math.ceil(length/5)
        shore.extend(a+(b-a)*(np.arange(n)[:,None]+.5)/n)
        seaward.extend([[-dz/length,dx/length]]*n)
distance,k=cKDTree(shore).query(points)
water=(s[ix]>8400)&(s[ix]<20400)&(np.sum((points-c[ix])*norm[ix],axis=1)<0)
wet=water & (np.sum((points-np.array(shore)[k])*np.array(seaward)[k],axis=1)>0)
local[wet & (distances>22) & ((distance<40)|(heights<=0))]=-3
for aa,bb in [(548,613),(2993,3173),(6095,6167),(6748,6765),(21657,21689)]:
    local[(s[ix]>aa+5)&(s[ix]<bb-5)&(distances<130)]=-3
# Clear a cut under the tunnel. The renderer closes the crown separately
# so no coarse DEM triangle crosses either portal.
inside=(s[ix]>20548)&(s[ix]<20932)
local[inside & (distances<24)]=level[inside & (distances<24)]
# Public approach from R10 to the street south of Aira Elementary.
# Do not route through the school grounds. Sample heights on the street.
area={w['id']:w for w in elements('school-ways')}
def shape(w):return np.array([xy(p) for p in w['geometry']])
approach=shape(area[124040417])[::-1]
chain=np.r_[0,np.cumsum(np.linalg.norm(np.diff(approach,axis=0),axis=1))]
drive=gs(interp(chain,approach,np.arange(0,337,1)),3,axis=0,mode='nearest')
streetY=gs(median_filter(ht(drive,15),11),10)
if not np.isfinite(streetY).all():raise ValueError('Check DEM5A school street tiles')
streetTree=cKDTree(drive)
offset,ix2=streetTree.query(points)
inside=offset<27
local[inside]=np.minimum(local[inside],streetY[ix2[inside]]-.72)
# Keep all 16 m grid triangles under the school yard. Grow the outline
# by a cell diagonal so triangles with no interior vertex are also covered.
outline=shape(area[608364798])
field=(points[:,0]>outline[:,0].min()-23)&(points[:,0]<outline[:,0].max()+23)
field&=(points[:,1]>outline[:,1].min()-23)&(points[:,1]<outline[:,1].max()+23)
ids=np.flatnonzero(field)
delta=points[ids]
cover=np.zeros(len(ids),dtype=bool)
margin=cover.copy()
for a,b in zip(outline,outline[1:]):
    v=b-a
    if v[1]:
        cover^=((delta[:,1]>a[1])!=(delta[:,1]>b[1]))&(delta[:,0]<a[0]+(delta[:,1]-a[1])*v[0]/v[1])
    t=np.clip((delta-a)@v/max(.001,v@v),0,1)
    margin|=np.linalg.norm(delta-a-t[:,None]*v,axis=1)<23
ids=ids[cover|margin]
local[ids]=np.minimum(local[ids],10.3)
school=dict(level=10.53,road=np.column_stack([drive,streetY]).round(3).tolist(),
            boundary=outline[:-1].round(2).tolist(),campus=[],houses=[],streets=[])
for w in area.values():
    if w['tags'].get('highway') in ('residential','unclassified','tertiary') and w['id']!=124040417:
        # Clip scenic streets before the drivable pavement and its shoulders.
        line=shape(w)
        chain=np.r_[0,np.cumsum(np.linalg.norm(np.diff(line,axis=0),axis=1))]
        line=interp(chain,line,np.linspace(0,chain[-1],int(chain[-1]/3)+2))
        valid=(streetTree.query(line)[0]>10)&(tree.query(line)[0]>50)&(np.linalg.norm(line-[875,-6420],axis=1)<305)
        for indices in np.split(np.arange(len(line)),np.flatnonzero(np.diff(valid))+1):
            if len(indices)>1 and valid[indices[0]]:
                school['streets'].append(line[indices].round(2).tolist())
    if 'building' not in w['tags']:continue
    poly=shape(w)[:-1]
    if len(poly)<3:continue
    if w['tags']['building']=='school':
        school['campus'].append([w['id'],poly.round(2).tolist()])
    elif abs(near(poly.mean(axis=0))[1])>130:
        school['houses'].append(poly.round(2).tolist())
for w in elements('aira-bldg'):
    if w['id'] in area:continue
    poly=shape(w)[:-1]
    if len(poly)<3:continue
    centre=poly.mean(axis=0)
    if np.linalg.norm(centre-[875,-6420])<265 and abs(near(centre)[1])>130:
        school['houses'].append(poly.round(2).tolist())
terrain=[[int(x),int(z),*row]for (x,z),row in zip(keys,(local*10).round().astype(int).reshape(-1,289).tolist())]
out=dict(school=school,route=np.round(np.column_stack([c,elev,gs(dr,4)]),2).tolist(),lanes=lanes,names=names,
    signals=sig,cross=cross,arms=arms,bridges=bridges,build=build,shops=shops,rail=rail,poles=poles,parking=parking,
    terrain=terrain,attribution='© OpenStreetMap contributors, ODbL 1.0 / 国土地理院 標高タイルを加工')
# Distant relief, including Sakurajima, sampled on a 125 m grid.
xx,zz=np.meshgrid(np.arange(-19000,23001,125),np.arange(-17000,24001,125))
far=ht(np.column_stack([xx.flatten(),zz.flatten()]),12)
out['far']=np.maximum(-1,np.nan_to_num(far,nan=-1)).reshape(xx.shape).round().astype(int).tolist()
print({k:len(v)for k,v in out.items()});print(names);print('slopes',np.max(abs(np.diff(elev)/np.diff(ds))))
(root/'kagoshima.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
(root/'outline.js').write_text('// © OpenStreetMap contributors · ODbL 1.0\nexport const outline='+json.dumps(c[::93].round().astype(int).tolist())+';\n')
