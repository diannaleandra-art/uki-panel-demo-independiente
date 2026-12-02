import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const project='romo-sushi-la-serena',service='romo-operativo@'+project+'.iam.gserviceaccount.com';
const oidc=process.env.VERCEL_OIDC_TOKEN;
assert.equal(process.env.VERCEL_ENV,'preview');
const identity=JSON.parse(Buffer.from(oidc.split('.')[1],'base64url'));
assert.equal(identity.project_id,'prj_5VHLcRLvLuPdaSX4ED4peRVCU2LU');assert.equal(identity.environment,'preview');
const send=async(url,body,token)=>fetch(url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
const scope='https://www.googleapis.com/auth/cloud-platform';
const s=await send('https://sts.googleapis.com/v1/token',{grantType:'urn:ietf:params:oauth:grant-type:token-exchange',audience:'//iam.googleapis.com/projects/357980580915/locations/global/workloadIdentityPools/romo-vercel/providers/vercel-romos',subjectToken:oidc,scope,requestedTokenType:'urn:ietf:params:oauth:token-type:access_token',subjectTokenType:'urn:ietf:params:oauth:token-type:jwt'});
if(!s.ok){console.log('ROMO_PUBLICATION_CHECK '+JSON.stringify({federation:s.status}));process.exit(0);}
const g=await send('https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/'+service+':generateAccessToken',{scope:[scope],lifetime:'300s'},(await s.json()).access_token);
if(!g.ok){console.log('ROMO_PUBLICATION_CHECK '+JSON.stringify({scope:g.status}));process.exit(0);}
const {accessToken}=await g.json();
const permissions=['firebaserules.rulesets.get','firebaserules.rulesets.create','firebaserules.releases.get','firebaserules.releases.update'];
const ops=await Promise.allSettled([send('https://cloudresourcemanager.googleapis.com/v1/projects/'+project+':testIamPermissions',{permissions},accessToken),
 send('https://firebaserules.googleapis.com/v1/projects/'+project+'/releases/cloud.firestore',null,accessToken)]);
const result={};
for(const [i,o] of ops.entries()){
 if(o.status!=='fulfilled')continue;
 const r=o.value,info=await r.json();
 if(i===0){result.permStatus=r.status;result.permissions=Array.isArray(info.permissions)?info.permissions:[];}
 if(i===1){result.releaseStatus=r.status;if(r.ok&&info.rulesetName?.startsWith('projects/'+project+'/rulesets/')){
  result.ruleset=info.rulesetName;
  const f=await send('https://firebaserules.googleapis.com/v1/'+info.rulesetName,null,accessToken);
  result.ruleStatus=f.status;
  if(f.ok){const x=await f.json(),src=x.source?.files??[];result.files=src.map(v=>({name:v.name,sha256:createHash('sha256').update(v.content??'').digest('hex'),hasAccumulated:v.content?.includes('match /acumulado/cuenta')??false}));}
 }}
}
console.log('ROMO_PUBLICATION_CHECK '+JSON.stringify(result));
