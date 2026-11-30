const $ = id => document.getElementById(id);

let active = false;
let media = null;
let photoStream = null;
let photoBlob = null;
let areaCode = "";
let scanTimer = null;

const DB_NAME = "rondasqr-local";
const STORE = "records";
const SERVER_URL = "https://script.google.com/macros/s/AKfycbwypS41PM--a9sWjtlnlAVrKkvQCpD2D3Mk6_ObsCnDvNhca68OKltP-wRI1WEN5swr/exec";

// ABRIR BANCO DE DADOS
function dbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);

    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE, {
          keyPath: "id"
        });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// BUSCAR REGISTROS
async function dbAll() {
  const db = await dbOpen();

  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, "readonly");
    const r = t.objectStore(STORE).getAll();

    r.onsuccess = () => {
      resolve(
        r.result.sort((a, b) => b.clientTime - a.clientTime)
      );
    };

    r.onerror = () => reject(r.error);
  });
}

// SALVAR REGISTRO
async function dbPut(row) {
  const db = await dbOpen();

  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, "readwrite");

    t.objectStore(STORE).put(row);

    t.oncomplete = resolve;
    t.onerror = () => reject(t.error);
  });
}
// CONVERTER FOTO PARA BASE64
function fotoParaBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);

    reader.readAsDataURL(blob);
  });
}
// MOSTRAR MENSAGEM
function status(text) {
  $("msg").textContent = text;
  $("msg").classList.remove("hidden");
}

// VALIDAR AS 24 ÁREAS
function validArea(c) {
  return /^AREA(?:0[1-9]|1[0-9]|2[0-4])$/.test(c);
}

// IDENTIFICAR ÁREA
function setArea(c) {
  c = String(c || "")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "");

  const match = c.match(/^AREA(\d{1,2})$/);

  if (match) {
    c = "AREA" + match[1].padStart(2, "0");
  }

  if (!validArea(c)) {
    areaCode = "";

    $("area").textContent =
      "Código inválido. Use ÁREA 1 até ÁREA 24.";

    $("area").classList.remove("hidden");

    return false;
  }

  areaCode = c;
  $("code").value = c;

  $("area").textContent =
    "Área identificada: " + c;

  $("area").classList.remove("hidden");

  return true;
}

// INICIAR RONDA
async function start() {
  if (!$("guard").value.trim()) {
    alert("Informe o usuário ou nome do vigilante.");
    return;
  }

  active = true;

  $("access").classList.add("hidden");
  $("work").classList.remove("hidden");

  status(
    "Ronda iniciada localmente. Faça a leitura do QR Code."
  );
}

// LER QR CODE COM A BIBLIOTECA jsQR
async function scan() {
  if (!active) return;

  if (typeof jsQR !== "function") {
    status("Biblioteca de leitura QR não carregada.");
    return;
  }

  try {
    media = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" }
      },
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
      if (!video.videoWidth || !video.videoHeight) {
        return;
      }

      const largura = 960;

      const altura = Math.round(
        video.videoHeight * largura / video.videoWidth
      );

      canvas.width = largura;
      canvas.height = altura;

      contexto.drawImage(
        video,
        0,
        0,
        largura,
        altura
      );

      const imagem = contexto.getImageData(
        0,
        0,
        largura,
        altura
      );

      const resultado = jsQR(
        imagem.data,
        imagem.width,
        imagem.height
      );

      if (resultado && setArea(resultado.data)) {
        stopScan();
        status (
          "QR Code lido.Agora fotografe o local."
          );
        }
    }, 300);
  } catch (erro) {
    status(
      "Não foi possível abrir a câmera. Verifique a permissão do aparelho."
    );
  }
}

// ENCERRAR LEITOR QR
function stopScan() {
  clearInterval(scanTimer);
  scanTimer = null;

  if (media) {
    media.getTracks().forEach(t => t.stop());
    media = null;
  }

  $("video").classList.add("hidden");
}

// ABRIR CÂMERA PARA FOTOGRAFIA
async function openPhoto() {
  try {
    photoStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" }
      },
      audio: false
    });

    $("photoVideo").srcObject = photoStream;

    $("photoVideo").classList.remove("hidden");
    $("capture").classList.remove("hidden");

  } catch (e) {
    status(
      "Permita o acesso à câmera para fotografar a área."
    );
  }
}

// CAPTURAR FOTOGRAFIA
async function capture() {
  const v = $("photoVideo");
  const c = $("canvas");

  if (!v.videoWidth) {
    status("A câmera ainda está iniciando.");
    return;
  }

  c.width = v.videoWidth;
  c.height = v.videoHeight;

  c.getContext("2d").drawImage(
    v,
    0,
    0,
    c.width,
    c.height
  );

  photoBlob = await new Promise(resolve => {
    c.toBlob(resolve, "image/jpeg", 0.78);
  });

  if (!photoBlob) {
    status("Não foi possível capturar a fotografia.");
    return;
  }

  $("preview").src = URL.createObjectURL(photoBlob);
  $("preview").classList.remove("hidden");

  $("save").disabled = !(areaCode && photoBlob);

  status(
    "Foto capturada. Salve o ponto para manter o registro no aparelho."
  );
}

// SALVAR PONTO NO APARELHO
async function save() {
  const c = $("code").value.trim().toUpperCase();

  if (!setArea(c) || !photoBlob) {
    status("QR Code e fotografia são obrigatórios.");
    return;
  }

  const now = new Date();

  const row = {
    id: crypto.randomUUID
      ? crypto.randomUUID()
      : String(Date.now()) + "-" + Math.random(),

    guard: $("guard").value.trim(),
    shift: $("shift").value,
    areaCode: areaCode,
    clientTime: now.getTime(),
    clientTimeISO: now.toISOString(),
    photo: photoBlob,
    latitude: null,
    longitude: null,
    syncStatus: "PENDENTE"
  };

  // CAPTURAR GPS
  if (navigator.geolocation) {
    try {
      const p = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          resolve,
          reject,
          {
            enableHighAccuracy: true,
            timeout: 5000,
            maximumAge: 0
          }
        );
      });

      row.latitude = p.coords.latitude;
      row.longitude = p.coords.longitude;

    } catch (e) {
      status("GPS não capturado. Autorize a localização e tente novamente.");
      return;
    }
  } else {
    status("Este aparelho não disponibiliza localização GPS.");
    return;
  }

  // CONFIRMAR GPS OBRIGATÓRIO
  if (row.latitude === null || row.longitude === null) {
    status("GPS obrigatório. A ronda não foi salva.");
    return;
  }

  // GRAVAR NO BANCO LOCAL
  await dbPut(row);

  photoBlob = null;

  $("preview").classList.add("hidden");
  $("save").disabled = true;

  $("code").value = "";

  areaCode = "";

  $("area").classList.add("hidden");

  stopPhoto();

  status(
    "Registro salvo com sucesso. GPS capturado: " +
    row.latitude + ", " + row.longitude
  );

  await render();
}

// ENCERRAR CÂMERA DE FOTOGRAFIA
function stopPhoto() {
  if (photoStream) {
    photoStream.getTracks().forEach(t => t.stop());
    photoStream = null;
  }

  $("photoVideo").classList.add("hidden");
  $("capture").classList.add("hidden");
}

// ATUALIZAR LISTA DE REGISTROS
async function render() {
  const rows = await dbAll();

  $("records").innerHTML = "";

  const pending = rows.filter(
    r => r.syncStatus === "PENDENTE"
  ).length;

  $("pending").textContent = pending + " pendentes";

  rows.slice(0, 25).forEach(r => {
    const d = document.createElement("div");

    d.className = "item";

    const gps =
      r.latitude != null &&
      r.longitude != null
        ? " — GPS: " +
          Number(r.latitude).toFixed(6) +
          ", " +
          Number(r.longitude).toFixed(6)
        : " — GPS não capturado";

    d.textContent =
      new Date(r.clientTime).toLocaleString() +
      " — " + r.guard +
      " — " + r.areaCode +
      " — " + r.syncStatus +
      gps;

    $("records").appendChild(d);
  });

  if (!rows.length) {
    $("records").textContent =
      "Ainda não há registros neste aparelho.";
  }
}
// EXPORTAR REGISTROS PARA BACKUP
async function exportRows() {
  const rows = await dbAll();

  const clean = [];

  for (const r of rows) {
    const photo = await r.photo.arrayBuffer();

    clean.push({
      ...r,

      photoBase64: btoa(
        String.fromCharCode(
          ...new Uint8Array(photo)
        )
      ),

      photo: undefined
    });
  }

  const blob = new Blob(
    [JSON.stringify(clean, null, 2)],
    {
      type: "application/json"
    }
  );

  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");

  a.href = url;

  a.download =
    "rondasqr-pendentes-" + Date.now() + ".json";

  a.click();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

// ATUALIZAR INDICADOR DE INTERNET
function updateNet() {
  $("net").textContent = navigator.onLine
    ? "Conectado"
    : "Offline — registros locais";

  $("net").className = "pill";
}

// CONECTAR BOTÕES ÀS FUNÇÕES
$("start").addEventListener("click", start);

$("scan").addEventListener("click", scan);

$("camera").addEventListener("click", openPhoto);

$("capture").addEventListener("click", capture);

$("save").addEventListener("click", save);

$("code").addEventListener("input", () => {
  if (setArea($("code").value)) {
    $("save").disabled = !photoBlob;
  }
});

$("export").addEventListener("click", exportRows);

$("refresh").addEventListener("click", render);

window.addEventListener("online", updateNet);

window.addEventListener("offline", updateNet);

// INICIALIZAÇÃO
updateNet();

render();
// TESTAR COMUNICAÇÃO COM APPS SCRIPT
async function testarConexaoServidor() {
  try {
    const resposta = await fetch(
      SERVER_URL + "?teste=conexao",
      {
        method: "GET",
        redirect: "follow"
      }
    );

    const dados = await resposta.json();

    alert(JSON.stringify(dados));

  } catch (erro) {
    alert("Falha na comunicação: " + erro.message);
  }
}
testarConexaoServidor();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
