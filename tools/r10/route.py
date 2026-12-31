from read import *
from heapq import heappush,heappop
edges=collections.defaultdict(list)
for w in W.values():
 if w['tags']['highway']!='trunk':continue
 for a,b in zip(w['nodes'],w['nodes'][1:]):
  l=dist(N[a],N[b])
  if w['tags'].get('oneway')!='-1':edges[a].append((l,b,w['id']))
  if w['tags'].get('oneway')!='yes':edges[b].append((l,a,w['id']))
def get(start,end):
 def getids(s):return [i for i,n in N.items() if n.get('tags',{}).get('name')==s] if type(s)==str else [s]
 frontier=[(0,i,0,[]) for i in getids(start)]
 seen=set();ends=getids(end)
 while frontier:
  d,i,w,rows=heappop(frontier)
  if i in seen:continue
  seen.add(i);r=rows+[(d,i,w)]
  if i in ends:return r
  for l,j,v in edges[i]:heappush(frontier,(d+l,j,v,r))
 return []
