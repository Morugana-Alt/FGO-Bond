import {init,solve} from './engine.js'
self.onmessage=({data:{db,s,fixed}})=>{
 try{
  const list=solve(init(db),s,fixed,count=>self.postMessage({count}))
  self.postMessage({list})
 }catch(e){self.postMessage({error:e.message})}
}
