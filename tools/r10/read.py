import json,math,collections
d=json.load(open('osm'))
W={n['id']:n for n in d['elements'] if n['type']=='way'}
N={n['id']:n for n in d['elements'] if n['type']=='node'}
def dist(a,b):
 return math.hypot((a['lon']-b['lon'])*94800,(a['lat']-b['lat'])*110880)
def pos(n):return '%.5f,%.5f'%(n['lat'],n['lon'])
