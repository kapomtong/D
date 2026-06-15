const FIREBASE_DB_URL = "https://shop-25ffb-default-rtdb.asia-southeast1.firebasedatabase.app";

const USER_AGENTS = [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.6261.119 Mobile Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36"
];

async function getFirebaseKeys() {
    try { const res = await fetch(`${FIREBASE_DB_URL}/ngl_spammer_keys.json`); return await res.json() || {}; } catch (e) { return {}; }
}

async function updateSingleKeyField(key, fields) {
    await fetch(`${FIREBASE_DB_URL}/ngl_spammer_keys/${key}.json`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields)
    });
}

async function decreaseKeyCreditServerSide(key, amount = 1) {
    try {
        const res = await fetch(`${FIREBASE_DB_URL}/ngl_spammer_keys/${key}/credits.json`);
        const currentCredits = await res.json();
        if (currentCredits !== null && currentCredits > 0) {
            let nextCredits = Math.max(0, currentCredits - amount);
            await fetch(`${FIREBASE_DB_URL}/ngl_spammer_keys/${key}/credits.json`, {
                method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(nextCredits)
            });
        }
    } catch (e) {}
}

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST Only' });

    const { action, key, username, question, deviceId, requestedMode, isFirstPacket, targetKey, targetCredit, shutdownStatus } = req.body;

    // ระบบรักษาความปลอดภัยคีย์แอดมินสูงสุด เปลี่ยนสิทธิ์ขาดให้ Poom คนเดียว
    const isPermanentKey = (key === 'Poom');

    if (action === 'check_maintenance') {
        try {
            const resM = await fetch(`${FIREBASE_DB_URL}/ngl_global_shutdown.json`);
            return res.status(200).json({ isShutdown: await resM.json() });
        } catch (e) { return res.status(200).json({ isShutdown: false }); }
    }

    // ประตูควบคุมสั่งงานของแอดมิน (สิทธิ์เฉพาะ Poom)
    if (action && action.startsWith('admin_')) {
        if (!isPermanentKey) return res.status(403).json({ error: 'ปฏิเสธคำขอ: นายไม่มีสิทธิ์เข้าถึงคำสั่งนี้นะจ๊ะ!' });
        try {
            if (action === 'admin_get_keys') {
                const keys = await getFirebaseKeys();
                let activeCount = 0;
                const now = Math.floor(Date.now() / 1000);
                Object.values(keys).forEach(v => {
                    if ((v.isBlasting === true || v.isBlasting === "true") && v.lastTimestamp && (now - v.lastTimestamp <= 15)) activeCount++;
                });
                const counterRes = await fetch(`${FIREBASE_DB_URL}/ngl_global_counter.json`);
                const shutRes = await fetch(`${FIREBASE_DB_URL}/ngl_global_shutdown.json`);
                return res.status(200).json({ success: true, keys, globalCounter: await counterRes.json() || 0, isSystemShutdown: await shutRes.json(), activeCount });
            }
            if (action === 'admin_global_shutdown') {
                await fetch(`${FIREBASE_DB_URL}/ngl_global_shutdown.json`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(shutdownStatus === 'true') });
                return res.status(200).json({ message: 'เปลี่ยนระบบล็อกหน้าต่างหลักสำเร็จ!' });
            }
            if (!targetKey) return res.status(400).json({ error: 'ไม่พบคีย์ปลายทาง' });

            if (action === 'admin_add_key') {
                await updateSingleKeyField(targetKey, { credits: parseInt(targetCredit) || 1000, forceStopRequested: false, isBlasting: false, allowHyperMode: false, usedBy: "" });
                return res.status(200).json({ message: `งอกคีย์ [ ${targetKey} ] ลงฐานข้อมูลสำเร็จ` });
            }
            if (action === 'admin_toggle_hyper_allow') {
                const kData = (await getFirebaseKeys())[targetKey] || {};
                const nextState = !(kData.allowHyperMode === true || kData.allowHyperMode === "true");
                await updateSingleKeyField(targetKey, { allowHyperMode: nextState });
                return res.status(200).json({ message: `เปลี่ยนสิทธิ์มหาประลัยคีย์ ${targetKey} เป็น: ${nextState ? '✅ ผ่านฉลุย' : '❌ บล็อก'}` });
            }
            if (action === 'admin_delete_key') {
                await fetch(`${FIREBASE_DB_URL}/ngl_spammer_keys/${targetKey}.json`, { method: 'DELETE' });
                return res.status(200).json({ message: 'ลบคีย์ถาวรเรียบร้อย' });
            }
            if (action === 'admin_reset_key') {
                await updateSingleKeyField(targetKey, { usedBy: "", isBlasting: false, forceStopRequested: false });
                return res.status(200).json({ message: 'ปลดล็อกเครื่องและล้างงานสำเร็จ' });
            }
            if (action === 'admin_force_stop') {
                await updateSingleKeyField(targetKey, { forceStopRequested: true, isBlasting: false });
                return res.status(200).json({ message: 'สั่งดับไฟตัดสัญญาณคีย์นี้เรียบร้อย' });
            }
        } catch (e) { return res.status(500).json({ error: 'ระบบแอดมินฐานข้อมูลขัดข้อง' }); }
    }

    // --- ส่วนบริการยิงปกติของผู้ใช้ทั่วไป ---
    try {
        const globalShutdownRes = await fetch(`${FIREBASE_DB_URL}/ngl_global_shutdown.json`);
        if (await globalShutdownRes.json() === true && !isPermanentKey) return res.status(200).json({ isSystemOffline: true });

        const registeredKeys = await getFirebaseKeys();
        if (!isPermanentKey && !registeredKeys[key]) return res.status(403).json({ error: 'ไม่พบคีย์ในระบบ!' });

        const keyData = registeredKeys[key] || {};

        // ตรวจสอบกฎการขอยิงโหมดมหาประลัย (ต้องได้อนุญาตจากภูมิเท่านั้น)
        if (requestedMode === 'hyper' && !isPermanentKey && !(keyData.allowHyperMode === true || keyData.allowHyperMode === "true")) {
            return res.status(200).json({ notAllowHyper: true });
        }

        if (!isPermanentKey) {
            if (keyData.credits !== undefined && keyData.credits <= 0) return res.status(200).json({ outOfCredits: true });
            if (keyData.forceStopRequested === true || keyData.forceStopRequested === "true") {
                if (isFirstPacket) await updateSingleKeyField(key, { forceStopRequested: false });
                else return res.status(200).json({ forceStopped: true });
            }
            if (keyData.usedBy && keyData.usedBy !== deviceId) return res.status(403).json({ error: 'คีย์โดนเครื่องอื่นล็อคใช้อยู่' });
        }

        const now = new Date();
        const unixTimestamp = Math.floor(now.getTime() / 1000);
        await updateSingleKeyField(key, {
            usedBy: isPermanentKey ? "" : deviceId, isBlasting: true, currentAttackTarget: username,
            lastMessageSent: question, lastActiveTime: now.toLocaleTimeString('th-TH'), lastTimestamp: unixTimestamp
        });

        if (action === 'client_finish') { await updateSingleKeyField(key, { isBlasting: false }); return res.status(200).json({ success: true }); }

        // แกนรันยิงจำลองชุดดีไวซ์สุ่มหัวเบราว์เซอร์กวนประสาทหลบระบบแบน
        const fireSinglePacket = async () => {
            try {
                const randomId = () => Math.random().toString(36).substring(2, 11) + '-' + Math.random().toString(36).substring(2, 11);
                const randomUA = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
                
                const response = await fetch('https://ngl.link/api/submit', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                        'User-Agent': randomUA,
                        'X-Requested-With': 'XMLHttpRequest'
                    },
                    body: `username=${encodeURIComponent(username)}&question=${encodeURIComponent(question)}&deviceId=${randomId()}&gameSlug=&referrer=`,
                    signal: AbortSignal.timeout(3000)
                });
                if (response.ok) {
                    if (!isPermanentKey) await decreaseKeyCreditServerSide(key, 1);
                    return true;
                }
            } catch (e) {}
            return false;
        };

        // สับกลไกโหมดมหาประลัย ยิงแบบพ่นกระจายความเร็วสูงไม่ค้างสายรอ (Flood & Forget)
        if (requestedMode === 'hyper') {
            const hyperPackets = [];
            // สั่งปล่อยพลังพร้อมกันรอบละ 4 นัดแบบท่อไร้ความต้านทานต่อคำขอหนึ่งครั้ง
            for (let i = 0; i < 4; i++) { hyperPackets.push(fireSinglePacket()); }
            Promise.all(hyperPackets).catch(() => {});
            return res.status(200).json({ success: true });
        }

        if (requestedMode === 'cyber') {
            Promise.all([fireSinglePacket(), fireSinglePacket()]).catch(() => {});
            return res.status(200).json({ success: true });
        }

        if (await fireSinglePacket()) return res.status(200).json({ success: true });
        return res.status(429).json({ error: 'NGL Rate Limit' });

    } catch (error) { return res.status(500).json({ error: 'Firewall Intercept' }); }
}

