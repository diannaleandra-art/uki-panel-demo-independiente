'use strict';
const {createHmac,timingSafeEqual}=require('node:crypto');
const ORIGEN='https://diannaleandra-art.github.io';
const ttl=90000;
const validSecret=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{40,160}$/.test(s);
const firma=(s,p)=>createHmac('sha256',s).update('romo:serena:eventos:lectura:v1\n'+p).digest('hex');
function emitir(principal,secret,now=Date.now()){
 if(typeof principal!=='string'||!principal||principal.length>200||!validSecret(secret))return null;
 const actor=createHmac('sha256',secret).update('romo:serena:eventos:actor:v1\n'+principal).digest('hex');
 const p='ROMOEV1.'+(now+ttl)+'.'+actor;
 return p+'.'+firma(secret,p);
}
function verificar(header,origin,secret,now=Date.now()){
 if(origin!==ORIGEN||!validSecret(secret)||typeof header!=='string')return false;
 const m=/^Bearer (ROMOEV1\.(\d{13})\.[a-f0-9]{64})\.([a-f0-9]{64})$/.exec(header);
 return !!m&&Number(m[2])>now&&Number(m[2])<=now+ttl&&
  timingSafeEqual(Buffer.from(m[3],'hex'),Buffer.from(firma(secret,m[1]),'hex'));
}
module.exports={emitir,verificar,ORIGEN};
