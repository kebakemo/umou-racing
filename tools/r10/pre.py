from route import *
import numpy as np
from scipy.ndimage import gaussian_filter1d as gs, map_coordinates
from scipy.spatial import cKDTree
import io,pathlib
def xy(n):
 return [(n['lon']-130.61)*94830,(31.665-n['lat'])*110885]
def path(a,b,rev=False):
 result=get(a,b)
 if rev:result=result[::-1]
 P=np.array([xy(N[i]) for _,i,_ in result])
 S=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]
 return P,S,result
A,B='加治木駅前','照国神社前'
P,S,F=path(A,B)
R,T,U=path(B,A,True)
def interp(S,P,s):return np.array([np.interp(s,S,c) for c in P.T]).T
def latlon(p):
 return (31.665-p[:,1]/110885,130.61+p[:,0]/94830)
def ht(p,z=14):
 lat,lon=latlon(p)
 X=(lon+180)/360*(1<<z)
 Y=(1-np.arcsinh(np.tan(np.radians(lat)))/np.pi)/2*(1<<z)
 out=np.full(len(p),np.nan)
 for x,y in set(zip(X.astype(int),Y.astype(int))):
  fn=pathlib.Path(f'fine{x}-{y}' if z==15 else f'hi{x}-{y}' if z==14 else f'd{x}{y}')
  if not fn.exists():continue
  grid=np.loadtxt(io.StringIO(fn.read_text().replace('e','-10')),delimiter=',')
  m=(X>=x)&(X<x+1)&(Y>=y)&(Y<y+1)
  out[m]=map_coordinates(grid,[(Y[m]-y)*256-.5,(X[m]-x)*256-.5],order=1,mode='nearest')
 return out
s=np.linspace(0,S[-1],int(S[-1]/2)+1)
p=interp(S,P,s)
r=interp(T,R,np.arange(0,T[-1],.5))
dr,I=cKDTree(r).query(p)
c=(p+r[I])/2
c=gs(c,2.65,axis=0,mode="nearest")
c[(s>1480)&(s<1570)]=gs(c,3.,axis=0)[(s>1480)&(s<1570)]
c[0]=P[0];c[-1]=P[-1]
ds=np.r_[0,np.cumsum(np.linalg.norm(np.diff(c,axis=0),axis=1))]
tan=np.gradient(c,axis=0);tan/=np.linalg.norm(tan,axis=1)[:,None]
norm=np.column_stack([-tan[:,1],tan[:,0]])
tree=cKDTree(c)
h=ht(c)
