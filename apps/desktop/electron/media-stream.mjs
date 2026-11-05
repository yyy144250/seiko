import { stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';

// The caller resolves a random, short-lived token to an already-authorized file.
// A URL never supplies a filesystem path. Range support enables native seeking.
export async function fileResponse(file, request) {
  if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405});
  const size=(await stat(file.path)).size;
  const headers={'Content-Type':file.type,'Accept-Ranges':'bytes','Cache-Control':'no-store'};
  let start=0,end=size-1,status=200;
  const range=request.headers.get('range');
  if(range) {
    const match=/^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1]&&!match[2])) return new Response(null,{status:416,headers:{'Content-Range':`bytes */${size}`}});
    start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
    end=match[1]?(match[2]?Math.min(Number(match[2]),size-1):size-1):size-1;
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>end||start>=size)
      return new Response(null,{status:416,headers:{'Content-Range':`bytes */${size}`}});
    status=206;headers['Content-Range']=`bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length']=String(Math.max(0,end-start+1));
  if(request.method==='HEAD'||size===0)return new Response(null,{status,headers});
  return new Response(Readable.toWeb(createReadStream(file.path,{start,end})),{status,headers});
}
