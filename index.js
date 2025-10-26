const express = require('express');
const cors = require('cors');
const fs = require('fs').promises;
const path = require('path');
const QRCode = require('qrcode');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = 5000;
const DB_PATH = path.join(__dirname, 'data', 'database.json');

// Middleware
app.use(cors({
     origin: '*',
     methods: ['GET', 'POST', 'PUT', 'DELETE'],
     allowedHeaders: ['Content-Type']
   }));
app.use(express.json());

// Helper function to read database
async function readDB() {
  try {
    const data = await fs.readFile(DB_PATH, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error reading database:', error);
    throw error;
  }
}

// Helper function to write database
async function writeDB(data) {
  try {
    await fs.writeFile(DB_PATH, JSON.stringify(data, null, 2));
  } catch (error) {
    console.error('Error writing database:', error);
    throw error;
  }
}

// API 1: Login
app.post('/api/login', async (req, res) => {
  try {
    const { userId, password } = req.body;
    const db = await readDB();
    
    const user = db.users.find(u => u.id === userId && u.password === password);
    
    if (user) {
      res.json({
        success: true,
        user: {
          id: user.id,
          name: user.name,
          role: user.role
        }
      });
    } else {
      res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// API 2: Create Gate Pass Request (Student)
app.post('/api/requests', async (req, res) => {
  try {
    const { studentId, reason, returnTime } = req.body;
    const db = await readDB();
    
    const student = db.users.find(u => u.id === studentId && u.role === 'student');
    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }
    
    const requestId = uuidv4();
    const newRequest = {
      id: requestId,
      studentId: studentId,
      studentName: student.name,
      reason: reason,
      returnTime: returnTime,
      status: 'pending',
      createdAt: new Date().toISOString(),
      remarks: '',
      qrCode: '',
      exitTime: null
    };
    
    db.requests.push(newRequest);
    await writeDB(db);
    
    res.json({
      success: true,
      message: 'Request submitted successfully',
      request: newRequest
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// API 3: Get All Requests (Moderator)
app.get('/api/requests', async (req, res) => {
  try {
    const db = await readDB();
    res.json({
      success: true,
      requests: db.requests
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// API 4: Get Student's Requests
app.get('/api/requests/student/:studentId', async (req, res) => {
  try {
    const { studentId } = req.params;
    const db = await readDB();
    
    const studentRequests = db.requests.filter(r => r.studentId === studentId);
    
    res.json({
      success: true,
      requests: studentRequests
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// API 5: Approve/Reject Request (Moderator)
app.put('/api/requests/:requestId', async (req, res) => {
  try {
    const { requestId } = req.params;
    const { status, remarks } = req.body;
    const db = await readDB();
    
    const request = db.requests.find(r => r.id === requestId);
    
    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }
    
    request.status = status;
    request.remarks = remarks || '';
    
    // Generate QR code if approved
    if (status === 'approved') {
      const qrData = JSON.stringify({
        requestId: request.id,
        studentId: request.studentId,
        studentName: request.studentName,
        returnTime: request.returnTime
      });
      request.qrCode = await QRCode.toDataURL(qrData);
    }
    
    await writeDB(db);
    
    res.json({
      success: true,
      message: `Request ${status} successfully`,
      request: request
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// API 6: Verify QR Code (Gatekeeper)
app.post('/api/verify-qr', async (req, res) => {
  try {
    const { requestId } = req.body;
    const db = await readDB();
    
    const request = db.requests.find(r => r.id === requestId);
    
    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Invalid QR code'
      });
    }
    
    if (request.status !== 'approved') {
      return res.status(400).json({
        success: false,
        message: 'Pass not approved'
      });
    }
    
    if (request.exitTime) {
      return res.status(400).json({
        success: false,
        message: 'Pass already used'
      });
    }
    
    request.exitTime = new Date().toISOString();
    await writeDB(db);
    
    res.json({
      success: true,
      message: 'Exit verified successfully',
      request: request
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// API 7: Get Approved Requests (Gatekeeper)
app.get('/api/requests/approved', async (req, res) => {
  try {
    const db = await readDB();
    const approvedRequests = db.requests.filter(r => r.status === 'approved');
    
    res.json({
      success: true,
      requests: approvedRequests
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`✅ Server running on http://localhost:${PORT}`);
  console.log(`📚 API Endpoints available:`);
  console.log(`   POST   /api/login`);
  console.log(`   POST   /api/requests`);
  console.log(`   GET    /api/requests`);
  console.log(`   GET    /api/requests/student/:studentId`);
  console.log(`   PUT    /api/requests/:requestId`);
  console.log(`   POST   /api/verify-qr`);
  console.log(`   GET    /api/requests/approved`);
});