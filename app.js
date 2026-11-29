const $=id=>document.getElementById(id);
let active=false, media=null, photoStream=null, photoBlob=null, areaCode="", detector=null, scanTimer=null;
const DB_NAME="rondasqr-local", STORE="records";
function dbOpen(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:"id"});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function dbAll(){const db=await dbOpen();return new Promise((resolve,reject)=>{const t=db.transaction(STORE,"readonly"),r=t.objectStore(STORE).getAll();r.onsuccess=()=>resolve(r.result.sort((a,b)=>b.clientTime-a.clientTime));r.onerror=()=>reject(r.error)})}
async function dbPut(row){const db=await dbOpen();return new Promise((resolve,reject)=>{const t=db.transaction(STORE,"readwrite");t.objectStore(STORE).put(row);t.oncomplete=resolve;t.onerror=()=>reject(t.error)})}
function status(text){$("msg").textContent=text;$("msg").classList.remove("hidden")}
function validArea(c){
  return /^AREA(?:0[1-9]|1[0-9]|2[0-4])$/.test(c);
}
function setArea(c){c=String(c||"").trim().toUpperCase();if(!validArea(c)){areaCode="";$("area").textContent="Código inválido. Use AREA01 a AREA20.";$("area").classList.remove("hidden");return false}areaCode=c;$("code").value=c;$("area").textContent="Área identificada: "+c;$("area").classList.remove("hidden");return true}
async function start(){if(!$("guard").value.trim()){alert("Informe o usuário ou nome do vigilante.");return}active=true;$("access").classList.add("hidden");$("work").classList.remove("hidden");status("Ronda iniciada localmente. Faça a leitura do QR Code.");}
async function scan() {
  if (!active) return;

  if (typeof jsQR !== "function") {
    status("Biblioteca de leitura QR não carregada.");
    return;
  }

  try {
    media = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });

    const video = $("video");
    const canvas = $("canvas");
    const contexto = canvas.getContext("2d", {
      willReadFrequently: true
    });

    video.srcObject = media;
    video.classList.remove("hidden");

    await video.play();

    scanTimer = setInterval(() => {
      if (!video.videoWidth || !video.videoHeight) return;

      const largura = 480;
      const altura = Math.round(
        video.videoHeight * largura / video.videoWidth
      );

      canvas.width = largura;
      canvas.height = altura;

      contexto.drawImage(video, 0, 0, largura, altura);

      const imagem = contexto.getImageData(
        0, 0, largura, altura
      );

      const resultado = jsQR(
        imagem.data,
        imagem.width,
        imagem.height
      );

      if (resultado && setArea(resultado.data)) {
        stopScan();
        status("QR Code lido. Agora fotografe o local.");
      }
    }, 300);

  } catch (erro) {
    status(
      "Não foi possível abrir a câmera. Verifique a permissão do aparelho."
    );
  }
}
try{detector=new BarcodeDetector({formats:["qr_code"]});media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});$("video").srcObject=media;$("video").classList.remove("hidden");await $("video").play();scanTimer=setInterval(async()=>{try{const codes=await detector.detect($("video"));if(codes.length&&setArea(codes[0].rawValue)){stopScan();status("QR Code lido. Agora fotografe o local.")}}catch(e){}},350)}catch(e){status("Não foi possível abrir o leitor. Verifique a permissão da câmera e informe o código manualmente.")}}
function stopScan(){clearInterval(scanTimer);scanTimer=null;if(media){media.getTracks().forEach(t=>t.stop());media=null}$("video").classList.add("hidden")}
async function openPhoto(){try{photoStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});$("photoVideo").srcObject=photoStream;$("photoVideo").classList.remove("hidden");$("capture").classList.remove("hidden")}catch(e){status("Permita o acesso à câmera para fotografar a área.")}}
async function capture(){const v=$("photoVideo"),c=$("canvas");if(!v.videoWidth){status("A câmera ainda está iniciando.");return}c.width=v.videoWidth;c.height=v.videoHeight;c.getContext("2d").drawImage(v,0,0);photoBlob=await new Promise(r=>c.toBlob(r,"image/jpeg",.78));$("preview").src=URL.createObjectURL(photoBlob);$("preview").classList.remove("hidden");$("save").disabled=!(areaCode&&photoBlob);status("Foto capturada. Salve o ponto para manter o registro no aparelho.")}
async function save(){const c=$("code").value.trim().toUpperCase();if(!setArea(c)||!photoBlob){status("QR Code e fotografia são obrigatórios.");return}const now=new Date();const row={id:crypto.randomUUID?crypto.randomUUID():String(Date.now())+"-"+Math.random(),guard:$("guard").value.trim(),shift:$("shift").value,areaCode,clientTime:now.getTime(),clientTimeISO:now.toISOString(),photo:photoBlob,latitude:null,longitude:null,syncStatus:"PENDENTE"};if(navigator.geolocation){try{const p=await new Promise((res,rej)=>navigator.geolocation.getCurrentPosition(res,rej,{enableHighAccuracy:true,timeout:5000}));row.latitude=p.coords.latitude;row.longitude=p.coords.longitude}catch(e){}}
await dbPut(row);photoBlob=null;$("preview").classList.add("hidden");$("save").disabled=true;$("code").value="";areaCode="";$("area").classList.add("hidden");stopPhoto();status("Registro salvo neste aparelho. Pendências preservadas para sincronização.");await render()}
function stopPhoto(){if(photoStream){photoStream.getTracks().forEach(t=>t.stop());photoStream=null}$("photoVideo").classList.add("hidden");$("capture").classList.add("hidden")}
async function render(){const rows=await dbAll();$("records").innerHTML="";let pending=rows.filter(r=>r.syncStatus==="PENDENTE").length;$("pending").textContent=pending+" pendentes";rows.slice(0,25).forEach(r=>{const d=document.createElement("div");d.className="item";d.textContent=new Date(r.clientTime).toLocaleString()+" — "+r.guard+" — "+r.areaCode+" — "+r.syncStatus;$("records").appendChild(d)});if(!rows.length)$("records").textContent="Ainda não há registros neste aparelho."}
async function exportRows(){const rows=await dbAll();const clean=[];for(const r of rows){const photo=await r.photo.arrayBuffer();clean.push({...r,photoBase64:btoa(String.fromCharCode(...new Uint8Array(photo))),photo:undefined})}const blob=new Blob([JSON.stringify(clean,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="rondasqr-pendentes-"+Date.now()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function updateNet(){$("net").textContent=navigator.onLine?"Conectado":"Offline — registros locais";$("net").className="pill"}
$("start").addEventListener("click",start);$("scan").addEventListener("click",scan);$("camera").addEventListener("click",openPhoto);$("capture").addEventListener("click",capture);$("save").addEventListener("click",save);$("code").addEventListener("input",()=>{if(setArea($("code").value))$("save").disabled=!photoBlob});$("export").addEventListener("click",exportRows);$("refresh").addEventListener("click",render);window.addEventListener("online",updateNet);window.addEventListener("offline",updateNet);updateNet();render();
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
