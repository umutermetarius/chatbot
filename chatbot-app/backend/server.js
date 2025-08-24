import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import OpenAI from "openai";
import multer from "multer";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mammoth from "mammoth"; 
import Tesseract from "tesseract.js";
import { fromPath } from "pdf2pic";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json());

// --------------------- MongoDB ---------------------
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("MongoDB Connected"))
  .catch((err) => console.log(err));

const ChatSchema = new mongoose.Schema({
  role: String,
  content: String,
  createdAt: { type: Date, default: Date.now },
});

const ConversationSchema = new mongoose.Schema({
  title: String,
  createdAt: { type: Date, default: Date.now },
  messages: [ChatSchema],
});

const Conversation = mongoose.model("Conversation", ConversationSchema);

// --------------------- OpenAI ---------------------
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// --------------------- File Upload ---------------------
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "uploads/");
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + "-" + file.originalname);
  },
});
const upload = multer({ storage });
app.use("/uploads", express.static("uploads"));

// Upload endpoint
app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    let fileContent = "";
    const ext = path.extname(req.file.originalname).toLowerCase();

    try {
      if (ext === ".txt") {
        fileContent = fs.readFileSync(req.file.path, "utf-8");
      } else if (ext === ".pdf") {
        const dataBuffer = fs.readFileSync(req.file.path);
        const pdfParse = (await import("pdf-parse")).default;
        const pdfData = await pdfParse(dataBuffer);
        

        if (pdfData.text && pdfData.text.trim().length > 0) {
          fileContent = pdfData.text.trim();
        } else {
          // OCR fallback
          const options = {
            density: 150,
            saveFilename: "ocr_page",
            savePath: path.join(__dirname, "uploads"),
            format: "png",
            width: 1200,
            height: 1600,
          };
          const storeAsImage = fromPath(req.file.path, options);
          let ocrText = "";
          const pageCount = pdfData.numpages || 1;

          for (let page = 1; page <= Math.min(pageCount, 5); page++) {
            try {
              const image = await storeAsImage(page);
              const result = await Tesseract.recognize(image.path, "eng");
              ocrText += result.data.text + "\n";
              fs.unlinkSync(image.path);
            } catch (ocrErr) {
              console.error(`OCR error on page ${page}:`, ocrErr);
            }
          }
          fileContent = ocrText.trim() || "Error reading PDF file.";
        }
      } else if (ext === ".docx") {
        const dataBuffer = fs.readFileSync(req.file.path);
        const result = await mammoth.extractRawText({ buffer: dataBuffer });
        fileContent = result.value.trim();
      } else if ([".jpg", ".jpeg", ".png"].includes(ext)) {
        const result = await Tesseract.recognize(req.file.path, "eng");
        fileContent = result.data.text.trim() || "Error reading image file.";
      } else {
        fileContent = "File type not supported for reading content.";
      }
    } catch (e) {
      console.error("File read error:", e);
      fileContent = "Error reading file.";
    }

    res.json({
      message: "File uploaded successfully",
      filePath: `/uploads/${req.file.filename}`,
      originalName: req.file.originalname,
      content: fileContent,
    });
  } catch (err) {
    console.error("Upload endpoint error:", err);
    res.status(500).json({ error: err.message });
  }
});
// ---------------------------------------------------------

// --------------------- Chat -----------------------------
app.post("/chat", async (req, res) => {
  const { messages, model, conversationId, file } = req.body;
  console.log("Incoming /chat request:", { model, conversationId, file });

  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "messages is missing or invalid" });
  }

  try {
    let chosenModel =
      typeof model === "string" && model.length > 0 ? model : "gpt-3.5-turbo";
    if (chosenModel === "gpt-4") chosenModel = "gpt-4o";

    const enrichedMessages = [...messages];
    if (file) {
      enrichedMessages.push({
        role: "user",
        content: `User uploaded a file: ${file.filePath} (original name: ${file.originalName})\nContent:\n${file.content}`,
      });
    }

    const response = await openai.chat.completions.create({
      model: chosenModel,
      messages: [
        {
          role: "system",
          content:
            "Sen GPT-4o tabanlı bir asistansın. Dosya içeriklerini okuyabilir ve analiz edebilirsin. Kullanıcı hangi model olduğunu sorarsa, GPT-4o olduğunu söyle.",
        },
        ...enrichedMessages,
      ],
      temperature: 0.7,
    });

    const reply = response.choices[0].message;
    let conversation;

    if (conversationId) {
      conversation = await Conversation.findById(conversationId);
      if (conversation) {
        conversation.messages.push(
          enrichedMessages[enrichedMessages.length - 1],
          reply
        );
        await conversation.save();
      }
    }

    if (!conversation) {
      const firstUserMessage = messages.find((m) => m.role === "user");
      const title = firstUserMessage?.content?.slice(0, 30) || "New Chat";
      conversation = await Conversation.create({
        title,
        messages: [enrichedMessages[enrichedMessages.length - 1], reply],
      });
    }

    res.json({ reply, conversationId: conversation._id });
  } catch (err) {
    console.error("Chat error:", err);
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

// --------------------- Conversations ---------------------
app.get("/conversations", async (req, res) => {
  try {
    const conversations = await Conversation.find({}, "_id title createdAt").sort({
      createdAt: -1,
    });
    res.json(conversations);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/conversations/:id", async (req, res) => {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation)
      return res.status(404).json({ error: "Conversation not found" });
    res.json(conversation.messages);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/conversations/:id", async (req, res) => {
  try {
    const result = await Conversation.findByIdAndDelete(req.params.id);
    if (!result)
      return res.status(404).json({ error: "Conversation not found" });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --------------------- Server ---------------------
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Backend running on ${PORT}`));
