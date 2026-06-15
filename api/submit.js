// api/submit.js - Vercel Serverless Function

const AGENT_REPOSITORIES = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_3_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.3.1 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
];

function createRandomIpAddress() {
    return `${Math.floor(Math.random() * 210) + 10}.${Math.floor(Math.random() * 254)}.${Math.floor(Math.random() * 254)}.${Math.floor(Math.random() * 254)}`;
}

export default async function handler(req, res) {
    // รองรับเฉพาะรูปแบบการร้องขอแบบ POST
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    const { licenseKey, username, question, deviceId } = req.body;

    // ระบบตรวจสอบสิทธิ์ขั้นพื้นฐาน (สามารถนำไปประยุกต์ร่วมกับ Database จริงได้)
    // ตรงนี้หากคุณต้องการเปิดให้ใช้งานสาธารณะ ให้เอาเงื่อนไขนี้ออกหรือตั้งตามใจชอบครับ
    if (!licenseKey) {
        return res.status(401).json({ error: 'สิทธิ์เข้าถึงระบบไม่ถูกต้อง' });
    }

    if (!username || !question) {
        return res.status(400).json({ error: 'ข้อมูลสำหรับส่งไปเป้าหมายระบุไม่ครบถ้วน' });
    }

    try {
        const allocatedUserAgent = AGENT_REPOSITORIES[Math.floor(Math.random() * AGENT_REPOSITORIES.length)];
        const simulatedSourceIp = createRandomIpAddress();

        // แก้ไขบั๊กสำคัญ: แปลงข้อมูลเป็น URLSearchParams Form-Encoded ให้ตรงกับสเปกที่ NGL ต้องการรับจริง
        const formattedPayload = new URLSearchParams();
        formattedPayload.append('username', username);
        formattedPayload.append('question', question);
        formattedPayload.append('deviceId', deviceId || 'GEN-CLIENT-ID');

        // จัดส่งข้อมูลไปยังเซิร์ฟเวอร์ปลายทางหลักของ NGL โดยตรง
        const targetConnection = await fetch('https://ngl.link/api/submit', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'Accept': '*/*',
                'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8',
                'User-Agent': allocatedUserAgent,
                'X-Forwarded-For': simulatedSourceIp,
                'Origin': 'https://ngl.link',
                'Referer': `https://ngl.link/${username}`
            },
            body: formattedPayload.toString()
        });

        // ตรวจอ่านสถานะความถูกต้องกลับจากเซิร์ฟเวอร์ผู้รับปลายทางจริง
        if (targetConnection.status === 200) {
            return res.status(200).json({ success: true });
        } else if (targetConnection.status === 429) {
            return res.status(429).json({ success: false, error: 'ระบบผู้รับมีการจำกัดปริมาณความถี่ชั่วคราว (Rate Limit)' });
        } else {
            return res.status(targetConnection.status).json({ success: false, error: `ระบบภายนอกรายงานข้อผิดพลาดรหัส [${targetConnection.status}]` });
        }

    } catch (systemError) {
        return res.status(500).json({ success: false, error: 'ระบบประมวลผลตัวกลางขัดข้องภายนอกขอบเขต' });
    }
}

