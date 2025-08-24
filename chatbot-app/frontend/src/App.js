import { useState, useEffect, useRef } from "react";
import axios from "axios";
import {
  Typography,
  Container,
  Card,
  CardContent,
  TextField,
  Button,
  Select,
  MenuItem,
  Box,
  InputLabel,
  FormControl,
  IconButton,
} from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import SendIcon from "@mui/icons-material/Send";

function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [model, setModel] = useState("gpt-3.5-turbo");
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const chatBoxRef = useRef(null);

  // Fetch all conversations
  useEffect(() => {
    const fetchConversations = async () => {
      try {
        const res = await axios.get("http://localhost:5000/conversations");
        setConversations(res.data);
      } catch (err) {
        console.error("Fetch conversations error:", err);
      }
    };
    fetchConversations();
  }, []);

  // Fetch messages for active conversation
  useEffect(() => {
    if (!activeConversationId) return;
    const fetchMessages = async () => {
      try {
        const res = await axios.get(
          `http://localhost:5000/conversations/${activeConversationId}`
        );
        setMessages(res.data);
      } catch (err) {
        console.error("Fetch messages error:", err);
      }
    };
    fetchMessages();
  }, [activeConversationId]);

  // Scroll chat to bottom
  useEffect(() => {
    if (chatBoxRef.current) {
      chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
    }
  }, [messages]);

  const deleteConversation = async (id) => {
    try {
      await axios.delete(`http://localhost:5000/conversations/${id}`);
      const res = await axios.get("http://localhost:5000/conversations");
      setConversations(res.data);

      if (activeConversationId === id) {
        setActiveConversationId(null);
        setMessages([]);
      }
    } catch (err) {
      console.error("Delete conversation error:", err);
    }
  };

  const sendMessage = async () => {
    if (!input.trim()) return;
    const newMessages = [...messages, { role: "user", content: input }];
    setMessages(newMessages);
    setInput("");

    try {
      const res = await axios.post("http://localhost:5000/chat", {
        messages: newMessages,
        model,
        conversationId: activeConversationId,
      });

      setMessages([...newMessages, res.data.reply]);

      if (!activeConversationId && res.data.conversationId) {
        setActiveConversationId(res.data.conversationId);
        const convRes = await axios.get("http://localhost:5000/conversations");
        setConversations(convRes.data);
      }
    } catch (err) {
      console.error("Send message error:", err);
    }
  };

  const handleFileChange = (e) => setSelectedFile(e.target.files[0]);

  const handleUpload = async () => {
    if (!selectedFile) return;
    const formData = new FormData();
    formData.append("file", selectedFile);

    try {
      const resUpload = await axios.post("http://localhost:5000/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      // Backend'e sadece mevcut mesajları ve dosya bilgisini gönderiyoruz
      const resChat = await axios.post("http://localhost:5000/chat", {
        messages,
        model,
        conversationId: activeConversationId,
        file: resUpload.data,
      });

      setMessages([
        ...messages,
        { role: "user", content: `📎 Uploaded file: ${resUpload.data.originalName}` },
        resChat.data.reply,
      ]);

      setSelectedFile(null);
    } catch (err) {
      console.error("File upload/chat error:", err);
    }
  };

  return (
    <Box sx={{ bgcolor: "#f5f5f5", minHeight: "100vh", display: "flex" }}>
      {/* Sidebar */}
      <Box
        sx={{
          width: 250,
          bgcolor: "#fff",
          borderRight: "1px solid #ddd",
          p: 2,
        }}
      >
        <Typography variant="h6" sx={{ mb: 2 }}>
          Chat History
        </Typography>
        <Button
          variant="contained"
          fullWidth
          sx={{ mb: 2 }}
          onClick={() => {
            setActiveConversationId(null);
            setMessages([]);
          }}
        >
          + New Chat
        </Button>
        <Box sx={{ maxHeight: "80vh", overflowY: "auto" }}>
          {conversations.map((conv) => (
            <Card
              key={conv._id}
              sx={{
                mb: 1,
                bgcolor: activeConversationId === conv._id ? "#e3f2fd" : "#fff",
              }}
            >
              <CardContent
                sx={{
                  p: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Box
                  sx={{ flexGrow: 1, cursor: "pointer" }}
                  onClick={() => setActiveConversationId(conv._id)}
                >
                  <Typography variant="body2">{conv.title || "New Chat"}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {new Date(conv.createdAt).toLocaleString()}
                  </Typography>
                </Box>
                <IconButton
                  size="small"
                  color="error"
                  onClick={() => deleteConversation(conv._id)}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </CardContent>
            </Card>
          ))}
        </Box>
      </Box>

      {/* Chat area */}
      <Container maxWidth="sm" sx={{ mt: 4 }}>
        <Card>
          <CardContent>
            <FormControl fullWidth sx={{ mb: 2 }}>
              <InputLabel id="model-label">Model</InputLabel>
              <Select
                labelId="model-label"
                value={model}
                onChange={(e) => setModel(e.target.value)}
              >
                <MenuItem value="gpt-3.5-turbo">GPT-3.5</MenuItem>
                <MenuItem value="gpt-4o">GPT-4o</MenuItem>
              </Select>
            </FormControl>

            {/* File Upload */}
            <Box sx={{ mb: 2 }}>
              <input type="file" onChange={handleFileChange} />
              <Button onClick={handleUpload} variant="contained" sx={{ ml: 1 }}>
                Upload
              </Button>
            </Box>

            {/* Chat messages */}
            <Box
              ref={chatBoxRef}
              sx={{
                border: "1px solid #ddd",
                borderRadius: 2,
                height: 300,
                overflowY: "auto",
                p: 2,
                mb: 2,
                bgcolor: "#fafafa",
              }}
            >
              {messages.map((m, i) => (
                <Typography key={i} sx={{ mb: 1 }}>
                  <b
                    style={{
                      color: m.role === "user" ? "#1976d2" : "#388e3c",
                    }}
                  >
                    {m.role}:
                  </b>{" "}
                  {m.content.split("\n").map((line, idx) => (
                    <span key={idx}>
                      {line}
                      <br />
                    </span>
                  ))}
                </Typography>
              ))}
            </Box>

            {/* Input area */}
            <Box sx={{ display: "flex", gap: 1, mb: 2 }}>
              <TextField
                fullWidth
                variant="outlined"
                placeholder="Type your message..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendMessage()}
              />
              <IconButton color="primary" onClick={sendMessage} sx={{ height: 56 }}>
                <SendIcon />
              </IconButton>
            </Box>
          </CardContent>
        </Card>
      </Container>
    </Box>
  );
}

export default App;
