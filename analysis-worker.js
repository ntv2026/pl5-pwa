'use strict';
importScripts('./engine.js?v=17.0.0');
self.onmessage=e=>{try{self.postMessage(self.PL5.evaluate(e.data.rows));}catch(err){self.postMessage({error:err.message});}};
