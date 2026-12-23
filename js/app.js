(function () {
  "use strict";

  var STORAGE_ENTRIES = "foodcal_entries";
  var STORAGE_SETTINGS = "foodcal_settings";
  var STORAGE_GOAL = "foodcal_goal";

  var DEFAULT_MODELS = {
    openai: "gpt-4o-mini",
    gemini: "gemini-1.5-flash"
  };

  // ---------- Elements ----------
  var $ = function (id) { return document.getElementById(id); };

  var fileInput = $("fileInput");
  var pickBtn = $("pickBtn");
  var analyzeBtn = $("analyzeBtn");
  var previewWrap = $("previewWrap");
  var previewImg = $("previewImg");
  var analyzeStatus = $("analyzeStatus");
  var nameInput = $("nameInput");
  var calInput = $("calInput");
  var saveBtn = $("saveBtn");
  var entriesList = $("entriesList");
  var emptyState = $("emptyState");
  var totalCalEl = $("totalCal");
  var mealCountEl = $("mealCount");
  var progressBar = $("progressBar");
  var goalInput = $("goalInput");
  var dateSelect = $("dateSelect");

  var settingsBtn = $("settingsBtn");
  var settingsModal = $("settingsModal");
  var closeSettings = $("closeSettings");
  var providerSelect = $("providerSelect");
  var apiKeyInput = $("apiKeyInput");
  var modelInput = $("modelInput");
  var saveSettingsBtn = $("saveSettingsBtn");

  var toastEl = $("toast");

  var currentPhotoDataUrl = null;
  var toastTimer = null;

  // ---------- Helpers ----------
  function todayISO() {
    var d = new Date();
    var tz = d.getTimezoneOffset() * 60000;
    return new Date(d - tz).toISOString().slice(0, 10);
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 2600);
  }

  function loadEntries() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_ENTRIES)) || [];
    } catch (e) {
      return [];
    }
  }

  function saveEntries(list) {
    localStorage.setItem(STORAGE_ENTRIES, JSON.stringify(list));
  }

  function loadSettings() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_SETTINGS)) || {};
    } catch (e) {
      return {};
    }
  }

  function saveSettings(settings) {
    localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(settings));
  }

  function loadGoal() {
    var g = localStorage.getItem(STORAGE_GOAL);
    return g ? Number(g) : 0;
  }

  function saveGoal(v) {
    localStorage.setItem(STORAGE_GOAL, String(v));
  }

  function fileToResizedDataUrl(file, maxDim, quality) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = reject;
      reader.onload = function () {
        var img = new Image();
        img.onerror = reject;
        img.onload = function () {
          var w = img.width, h = img.height;
          if (w > h && w > maxDim) { h = Math.round(h * (maxDim / w)); w = maxDim; }
          else if (h >= w && h > maxDim) { w = Math.round(w * (maxDim / h)); h = maxDim; }
          var canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", quality || 0.72));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function dataUrlToBase64(dataUrl) {
    return dataUrl.split(",")[1];
  }

  function extractJson(text) {
    if (!text) return null;
    var match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try { return JSON.parse(match[0]); } catch (e) { return null; }
  }

  // ---------- Rendering ----------
  function render() {
    var date = dateSelect.value || todayISO();
    var all = loadEntries();
    var dayEntries = all.filter(function (e) { return e.date === date; });
    dayEntries.sort(function (a, b) { return b.ts - a.ts; });

    var total = dayEntries.reduce(function (sum, e) { return sum + (Number(e.calories) || 0); }, 0);
    totalCalEl.textContent = total;
    mealCountEl.textContent = dayEntries.length;

    var goal = loadGoal();
    if (goal > 0) {
      var pct = Math.min(100, Math.round((total / goal) * 100));
      progressBar.style.width = pct + "%";
      progressBar.style.background = total > goal
        ? "linear-gradient(90deg,#E5484D,#ff7a7a)"
        : "";
    } else {
      progressBar.style.width = "0%";
    }

    entriesList.innerHTML = "";
    if (dayEntries.length === 0) {
      emptyState.classList.add("show");
    } else {
      emptyState.classList.remove("show");
      dayEntries.forEach(function (entry) {
        entriesList.appendChild(buildEntryCard(entry));
      });
    }
  }

  function buildEntryCard(entry) {
    var card = document.createElement("div");
    card.className = "entry-card";

    var img = document.createElement("img");
    img.className = "entry-thumb";
    img.src = entry.photo || "";
    img.alt = entry.name;

    var info = document.createElement("div");
    info.className = "entry-info";

    var name = document.createElement("div");
    name.className = "entry-name";
    name.textContent = entry.name || "ไม่ระบุชื่อเมนู";

    var meta = document.createElement("div");
    meta.className = "entry-meta";
    meta.textContent = entry.time || "";

    info.appendChild(name);
    info.appendChild(meta);

    var cal = document.createElement("div");
    cal.className = "entry-cal";
    cal.textContent = (Number(entry.calories) || 0);
    var unit = document.createElement("span");
    unit.className = "entry-cal-unit";
    unit.textContent = "kcal";
    cal.appendChild(unit);

    var delBtn = document.createElement("button");
    delBtn.className = "entry-delete";
    delBtn.textContent = "✕";
    delBtn.title = "ลบรายการ";
    delBtn.addEventListener("click", function () {
      var all = loadEntries().filter(function (e) { return e.id !== entry.id; });
      saveEntries(all);
      render();
    });

    card.appendChild(img);
    card.appendChild(info);
    card.appendChild(cal);
    card.appendChild(delBtn);
    return card;
  }

  // ---------- Photo capture ----------
  pickBtn.addEventListener("click", function () { fileInput.click(); });

  fileInput.addEventListener("change", function () {
    var file = fileInput.files && fileInput.files[0];
    if (!file) return;
    fileToResizedDataUrl(file, 720, 0.75).then(function (dataUrl) {
      currentPhotoDataUrl = dataUrl;
      previewImg.src = dataUrl;
      previewWrap.classList.add("has-image");
      analyzeBtn.disabled = false;
      saveBtn.disabled = false;
      analyzeStatus.textContent = "";
      analyzeStatus.className = "analyze-status";
    }).catch(function () {
      showToast("ไม่สามารถอ่านรูปภาพได้");
    });
    fileInput.value = "";
  });

  // ---------- AI analysis ----------
  analyzeBtn.addEventListener("click", function () {
    if (!currentPhotoDataUrl) return;
    var settings = loadSettings();
    if (!settings.apiKey) {
      showToast("กรุณาตั้งค่า API key ก่อนใช้งาน");
      openSettings();
      return;
    }

    analyzeBtn.disabled = true;
    analyzeStatus.className = "analyze-status loading";
    analyzeStatus.textContent = "กำลังวิเคราะห์รูปภาพด้วย AI...";

    var call = settings.provider === "gemini" ? callGemini : callOpenAI;

    call(currentPhotoDataUrl, settings).then(function (result) {
      analyzeBtn.disabled = false;
      if (result && (result.name || result.calories != null)) {
        if (result.name) nameInput.value = result.name;
        if (result.calories != null) calInput.value = Math.round(result.calories);
        analyzeStatus.className = "analyze-status success";
        analyzeStatus.textContent = "วิเคราะห์สำเร็จ — ตรวจสอบและแก้ไขได้ก่อนบันทึก";
      } else {
        analyzeStatus.className = "analyze-status error";
        analyzeStatus.textContent = "ไม่สามารถอ่านผลลัพธ์ได้ กรุณากรอกเอง";
      }
    }).catch(function (err) {
      analyzeBtn.disabled = false;
      analyzeStatus.className = "analyze-status error";
      analyzeStatus.textContent = "เกิดข้อผิดพลาด: " + (err && err.message ? err.message : "ไม่ทราบสาเหตุ");
    });
  });

  var PROMPT = "You are a nutrition estimation assistant. Look at the food photo and identify the dish. " +
    "Respond with ONLY a compact JSON object, no markdown, no explanation, in this exact format: " +
    '{"name": "dish name in Thai", "calories": number}. ' +
    "The calories value must be your best estimate of total calories (kcal) for the visible portion shown in the photo.";

  function callOpenAI(dataUrl, settings) {
    var model = settings.model || DEFAULT_MODELS.openai;
    return fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + settings.apiKey
      },
      body: JSON.stringify({
        model: model,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: PROMPT },
              { type: "image_url", image_url: { url: dataUrl } }
            ]
          }
        ],
        max_tokens: 200
      })
    }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () { return {}; }).then(function (errBody) {
          throw new Error((errBody.error && errBody.error.message) || ("HTTP " + res.status));
        });
      }
      return res.json();
    }).then(function (data) {
      var text = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      return extractJson(text);
    });
  }

  function callGemini(dataUrl, settings) {
    var model = settings.model || DEFAULT_MODELS.gemini;
    var base64 = dataUrlToBase64(dataUrl);
    var mimeMatch = dataUrl.match(/^data:(image\/\w+);base64,/);
    var mimeType = mimeMatch ? mimeMatch[1] : "image/jpeg";

    var url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) +
      ":generateContent?key=" + encodeURIComponent(settings.apiKey);

    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: PROMPT },
            { inline_data: { mime_type: mimeType, data: base64 } }
          ]
        }]
      })
    }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () { return {}; }).then(function (errBody) {
          throw new Error((errBody.error && errBody.error.message) || ("HTTP " + res.status));
        });
      }
      return res.json();
    }).then(function (data) {
      var text = data.candidates && data.candidates[0] && data.candidates[0].content &&
        data.candidates[0].content.parts && data.candidates[0].content.parts[0] &&
        data.candidates[0].content.parts[0].text;
      return extractJson(text);
    });
  }

  // ---------- Save entry ----------
  saveBtn.addEventListener("click", function () {
    if (!currentPhotoDataUrl) return;
    var name = nameInput.value.trim();
    var calories = Number(calInput.value);

    if (!name) { showToast("กรุณากรอกชื่อเมนูอาหาร"); nameInput.focus(); return; }
    if (!calories && calories !== 0) { showToast("กรุณากรอกจำนวนแคลอรี่"); calInput.focus(); return; }

    var now = new Date();
    var entry = {
      id: Date.now() + "-" + Math.random().toString(36).slice(2, 8),
      date: todayISO(),
      time: now.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }),
      ts: now.getTime(),
      name: name,
      calories: calories,
      photo: currentPhotoDataUrl
    };

    var all = loadEntries();
    all.push(entry);
    saveEntries(all);

    // reset form
    currentPhotoDataUrl = null;
    previewImg.src = "";
    previewWrap.classList.remove("has-image");
    nameInput.value = "";
    calInput.value = "";
    analyzeBtn.disabled = true;
    saveBtn.disabled = true;
    analyzeStatus.textContent = "";
    analyzeStatus.className = "analyze-status";

    dateSelect.value = todayISO();
    render();
    showToast("บันทึกมื้ออาหารแล้ว 🎉");
  });

  // ---------- Goal & date ----------
  goalInput.addEventListener("input", function () {
    saveGoal(Number(goalInput.value) || 0);
    render();
  });

  dateSelect.addEventListener("change", render);

  // ---------- Settings modal ----------
  function openSettings() {
    var s = loadSettings();
    providerSelect.value = s.provider || "openai";
    apiKeyInput.value = s.apiKey || "";
    modelInput.value = s.model || "";
    settingsModal.hidden = false;
  }

  function closeSettingsModal() {
    settingsModal.hidden = true;
  }

  settingsBtn.addEventListener("click", openSettings);
  closeSettings.addEventListener("click", closeSettingsModal);
  settingsModal.addEventListener("click", function (e) {
    if (e.target === settingsModal) closeSettingsModal();
  });

  saveSettingsBtn.addEventListener("click", function () {
    var s = {
      provider: providerSelect.value,
      apiKey: apiKeyInput.value.trim(),
      model: modelInput.value.trim()
    };
    saveSettings(s);
    closeSettingsModal();
    showToast("บันทึกการตั้งค่าแล้ว");
  });

  // ---------- Init ----------
  function init() {
    dateSelect.value = todayISO();
    dateSelect.max = todayISO();
    var goal = loadGoal();
    if (goal > 0) goalInput.value = goal;
    render();
  }

  init();
})();
