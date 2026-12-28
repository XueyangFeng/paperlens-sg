"""Reference vectors for up to 100 points and 24 initial offsets."""
import random,json,numpy as np
vectors=[]
for k in sorted(set(range(101))|{111,123,200,222,256,314,321,456,512,666,777,888,999,1000,1024,1234,2020,2021,2022,2023,12345}):
 for i,rng in enumerate([np.random.RandomState,np.random.default_rng,random.Random]):
  for dist in ['uniform','normal']:
   r=rng(k)
   v=([r.random() if dist=='uniform' else r.gauss(0,1) for _ in range(124)] if i==2 else (r.random(124) if dist=='uniform' else r.standard_normal(124)))
   vectors.append(dict(code='E0'+str(i+1),name=['NumPy RandomState','NumPy default_rng','Python random'][i]+' '+dist+' seed='+str(k),v=[round(float(x),8) for x in v]))
with open('app/vectors.json','w') as f:json.dump(vectors,f,separators=(',',':'))
