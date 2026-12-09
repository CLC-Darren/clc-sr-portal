/* Cloudflare Worker - CLC SR Portal Background Video Upload */

const HOME_VIDEO_MAX_SIZE = 50 * 1024 * 1024; // 50MB
// 指定路徑：clc-assets 倉庫底下的 videos/sr/home-background.mp4
const HOME_VIDEO_FILE_PATH = 'videos/sr/home-background.mp4';
const HOME_VIDEO_MAX_BASE64 = Math.ceil(HOME_VIDEO_MAX_SIZE / 3) * 4;

const response = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    }
  });

function githubVideoHeaders(token) {
  return {
    'accept': 'application/vnd.github+json',
    'authorization': 'Bearer ' + token.trim(),
    'user-agent': 'clc-sr-portal-cloudflare-pages',
    'x-github-api-version': '2022-11-28'
  };
}

// 串流封裝：避免在 Worker 記憶體中複製 50MB 以上字串導致 CPU 或記憶體溢位
function videoCommitStream(base64Body, beginning, ending, expectedLength) {
  const reader = base64Body.getReader();
  const encoder = new TextEncoder();
  let stage = 0;
  let size = 0;
  let first = '';

  return new ReadableStream({
    async pull(controller) {
      if (stage === 0) {
        controller.enqueue(encoder.encode(beginning));
        stage = 1;
        return;
      }
      if (stage === 1) {
        const { value, done } = await reader.read();
        if (!done) {
          size += value.byteLength;
          if (size <= 64) {
            first += new TextDecoder().decode(value, { stream: true });
            if (first.length >= 8 && !/^[A-Za-z0-9+/=]+$/.test(first.trim().slice(0, 8))) {
              throw new Error('影片格式錯誤，僅接受 Base64 編碼。');
            }
          }
          if (size > expectedLength || size > HOME_VIDEO_MAX_BASE64) {
            throw new Error('影片超出 50 MB 大小限制。');
          }
          controller.enqueue(value);
          return;
        }
        if (size !== expectedLength) {
          throw new Error('傳輸內容大小不相符。');
        }
        stage = 2;
      }
      if (stage === 2) {
        controller.enqueue(encoder.encode(ending));
        stage = 3;
        controller.close();
      }
    },
    async cancel(reason) {
      try { await reader.cancel(reason); } catch (_) {}
    }
  });
}

// ---------------------------------------------------------------------------
// 上傳權限（與 YA 相同做法）：只有已驗證 Email 的 Admin / Superuser 可上傳。
// 以使用者的 Firebase ID Token 讀取 Firestore admin_users/{email}；Token 無效時 Firestore 會拒絕。
// ---------------------------------------------------------------------------
const FS_DEFAULT_PROJECT = 'clc-sr-portal';
const FS_DEFAULT_KEY = 'AIzaSyDq4QVCPxV9RHC0ciWSJgrZ9QnOsKK4B9w';
const BOOTSTRAP_ADMINS = ['darren710404@gmail.com', 'darren.lin@twclc.org'];

const b64urlText = s => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
  return new TextDecoder().decode(Uint8Array.from(b, c => c.charCodeAt(0)));
};

async function readAdminDoc(email, token, env, request) {
  const project = env?.FIREBASE_PROJECT_ID || FS_DEFAULT_PROJECT;
  const key = env?.FIREBASE_API_KEY || FS_DEFAULT_KEY;
  const url = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/admin_users/${encodeURIComponent(email)}?key=${encodeURIComponent(key)}`;
  const headers = { accept: 'application/json', authorization: 'Bearer ' + token };
  try { headers.referer = new URL(request.url).origin + '/'; } catch (_) {}
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
  if (!r.ok) return { status: r.status, data: null };
  const j = await r.json();
  const f = j.fields || {};
  return { status: 200, data: {
    role: f.role?.stringValue,
    active: f.active?.booleanValue,
    email: f.email?.stringValue
  } };
}

// 回傳 null 表示通過；否則回傳錯誤回應。
async function homeVideoAdminError(request, env) {
  const ownOrigin = new URL(request.url).origin;
  if (request.headers.get('origin') !== ownOrigin) return response({ error: '請從正式網站進行操作。' }, 403);
  const m = /^Bearer\s+([\w-]+\.[\w-]+\.[\w-]+)$/.exec(request.headers.get('authorization') || '');
  if (!m) return response({ error: '請先以管理員帳號登入。' }, 401);
  const token = m[1];
  let p;
  try { p = JSON.parse(b64urlText(token.split('.')[1])); } catch (_) { return response({ error: '無法確認登入權限。' }, 403); }
  const email = String(p.email || '').toLowerCase().trim();
  const project = env?.FIREBASE_PROJECT_ID || FS_DEFAULT_PROJECT;
  if (!email || p.email_verified !== true || p.aud !== project ||
      p.iss !== 'https://securetoken.google.com/' + project || !(p.exp * 1000 > Date.now())) {
    return response({ error: '登入已過期或無效，請重新登入。' }, 403);
  }
  let r;
  try { r = await readAdminDoc(email, token, env, request); } catch (_) { return response({ error: '無法確認管理員權限。' }, 503); }
  if (r.status === 200) {
    const d = r.data || {};
    const ok = BOOTSTRAP_ADMINS.includes(email) ||
      (d.role === 'admin' && d.active === true && (!d.email || d.email === email));
    return ok ? null : response({ error: '只有 Admin / Superuser 可以管理影片。' }, 403);
  }
  if (r.status === 404) {
    return BOOTSTRAP_ADMINS.includes(email) ? null : response({ error: '只有 Admin / Superuser 可以管理影片。' }, 403);
  }
  if (r.status === 401 || r.status === 403) return response({ error: '無法確認登入權限。' }, 403);
  return response({ error: '無法確認管理員權限。' }, 503);
}

async function uploadHomeVideo(request, env) {
  if (request.method !== 'POST') return response({ error: '只接受 POST 上傳。' }, 405);

  const denied = await homeVideoAdminError(request, env);
  if (denied) return denied;

  const token = env.GITHUB_VIDEO_TOKEN || env.GITHUB_TOKEN;
  const owner = env.GITHUB_OWNER || 'CLC-Darren';
  const repo = 'clc-assets';
  const branch = env.GITHUB_BRANCH || 'main';

  if (!token) {
    return response({ error: '尚未在 Cloudflare 設定 GITHUB_VIDEO_TOKEN 環境變數。' }, 503);
  }

  const declaredSize = request.headers.get('x-home-video-size') || '';
  const rawLength = request.headers.get('content-length') || '';
  if (!/^\d+$/.test(declaredSize)) {
    return response({ error: '影片大小資訊無效。' }, 400);
  }

  const size = Number(declaredSize);
  if (size <= 0 || size > HOME_VIDEO_MAX_SIZE) {
    return response({ error: '請使用不超過 50 MB 的 MP4。' }, 413);
  }

  const encodedLength = Math.ceil(size / 3) * 4;
  if (rawLength && (!/^\d+$/.test(rawLength) || Number(rawLength) !== encodedLength)) {
    return response({ error: '上傳資料大小不符。' }, 400);
  }

  if (!request.body) {
    return response({ error: '未接收到影片內容。' }, 400);
  }

  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${HOME_VIDEO_FILE_PATH}?ref=${encodeURIComponent(branch)}`;
  const headers = githubVideoHeaders(token);

  try {
    let oldSha = '';
    const existing = await fetch(apiUrl, { headers });
    if (existing.status === 200) {
      const data = await existing.json();
      oldSha = data.sha || '';
      if (!/^[a-f0-9]{40}$/.test(oldSha)) {
        return response({ error: '無法取得 GitHub 原影片版本識別碼。' }, 502);
      }
    } else if (existing.status !== 404) {
      return response({ error: `無法查詢 GitHub 影片版本 (HTTP ${existing.status})，請確認 Token 權限。` }, 502);
    }

    const beginning = JSON.stringify({
      message: 'Update homepage background video for CLC SR',
      branch: branch,
      ...(oldSha ? { sha: oldSha } : {}),
      content: ''
    });

    const prefix = beginning.slice(0, -2);
    const suffix = '"}';
    const body = videoCommitStream(request.body, prefix, suffix, encodedLength);

    const uploaded = await fetch(apiUrl.split('?')[0], {
      method: 'PUT',
      headers: { ...headers, 'content-type': 'application/json' },
      body,
      duplex: 'half'
    });

    if (!uploaded.ok) {
      const code = uploaded.status;
      const message = code === 401 || code === 403 
        ? 'GitHub Token 無效或缺少 Contents 寫入權限。'
        : code === 409 ? '檔案剛被更新產生衝突，請重新整理後再試。'
        : code === 404 ? '找不到指定的 GitHub 倉庫或目錄分支。'
        : `GitHub 更新失敗 (HTTP ${code})。`;
      return response({ error: message }, 502);
    }

    return response({ ok: true, videoPath: `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${HOME_VIDEO_FILE_PATH}` });
  } catch (error) {
    return response({ error: '連線 GitHub 處理失敗：' + error.message }, 502);
  }
}


const SEAT_BASE='/events/sr-christmas-2026/';
async function createSeatShare(request,env){
  if(!env.SEAT_SHARES)return response({error:'尚未綁定 SEAT_SHARES KV'},503);
  if(request.headers.get('origin')!==new URL(request.url).origin)return response({error:'來源不符'},403);
  const m=/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(request.headers.get('authorization')||'');
  if(!m)return response({error:'請登入 Superuser'},401);
  // Firestore 原有 events 規則會驗證 ID token 及 Superuser 權限，不信任未驗證的 JWT claims。
  const project=env.FIREBASE_PROJECT_ID||FS_DEFAULT_PROJECT,key=env.FIREBASE_API_KEY||FS_DEFAULT_KEY;
  const upstream=await fetch('https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(project)+'/databases/(default)/documents/events/christmas2026?key='+encodeURIComponent(key),{headers:{authorization:'Bearer '+m[1],referer:new URL(request.url).origin+'/'},signal:AbortSignal.timeout(10000)});
  if(!upstream.ok)return response({error:'無法讀取已儲存的餐會名單'},upstream.status===401||upstream.status===403?403:502);
  const doc=await upstream.json(),data=JSON.parse(doc.fields.json.stringValue),floor=data.floor;
  if(!floor||!Array.isArray(floor.tables)||!floor.tables.some(t=>t.people?.length))return response({error:'沒有已排桌名單'},409);
  const tables=floor.tables.map(t=>({id:String(t.id),label:String(t.label),x:Number(t.x),y:Number(t.y),seats:Number(t.seats||10),main:!!t.main,people:(t.people||[]).map(String)}));
  const genders=floor.genderByName||{},genderByName=Object.fromEntries(tables.flatMap(t=>t.people.map(p=>{const name=p.split(/[｜|]/)[0].trim();return [name,['brother','sister','unknown'].includes(genders[name])?genders[name]:'unknown'];})));
  const snapshot=JSON.stringify({createdAt:new Date().toISOString(),tables,genderByName});
  if(snapshot.length>200000)return response({error:'名單過大'},413);
  const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  await env.SEAT_SHARES.put('christmas2026:'+id,snapshot);
  return response({path:SEAT_BASE+'s/'+id+'?openExternalBrowser=1'});
}
async function seatShareRoute(request,env,url){
  if(url.pathname===SEAT_BASE+'api/share'&&request.method==='POST')return createSeatShare(request,env);
  const match=/^\/events\/sr-christmas-2026\/(s|api\/share)\/([a-f0-9]{32})\/?$/.exec(url.pathname);
  if(!match)return null;
  if(request.method!=='GET'&&request.method!=='HEAD')return response({error:'唯讀連結'},405);
  if(match[1]==='s'){
    return new Response(null,{status:302,headers:{location:SEAT_BASE+'view/?s='+match[2]+'&openExternalBrowser=1','cache-control':'no-store','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow, noarchive'}});
  }
  if(!env.SEAT_SHARES)return response({error:'分享儲存尚未設定'},503);
  const data=await env.SEAT_SHARES.get('christmas2026:'+match[2]);
  return data?new Response(data,{headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow, noarchive'}}):response({error:'找不到分享連結'},404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && !url.search && url.pathname === '/offline/' && env?.ASSETS?.fetch) {
      const res = await env.ASSETS.fetch(request);
      if (res.status !== 200 || !/^text\/html\b/i.test(res.headers.get('content-type') || '') || res.headers.has('set-cookie') || /\b(?:private|no-store)\b/i.test(res.headers.get('cache-control') || '')) return res;
      const out = new Response(res.body,res); out.headers.set('X-CLC-Offline-Public','1'); out.headers.set('Cache-Control','public, max-age=0, must-revalidate'); return out;
    }


    if(['/s','/s/','/seats','/seats/'].includes(url.pathname))return Response.redirect(new URL(SEAT_BASE+'view/?openExternalBrowser=1',url.origin).href,302);

    if(url.pathname.startsWith(SEAT_BASE)){try{const result=await seatShareRoute(request,env,url);if(result)return result;}catch(e){return response({error:'分享服務暫時無法使用'},503);}}

    if (url.pathname === '/api/home-video-upload') {
      return uploadHomeVideo(request, env);
    }

    if (env.ASSETS && env.ASSETS.fetch) {
      return env.ASSETS.fetch(request);
    }

    return fetch(request);
  }
};
