require("dotenv").config();

const express = require("express");
const cors = require("cors");
const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

app.use("/api/auth", authRoutes);

app.get("/", (request, response) => {
  response.send("Welcome to BookSwap Backend!");
});

const startServer = async () => {
  await connectDB();

  app.listen(PORT, () => {
    console.log(`BookSwap backend is running on http://localhost:${PORT}`);
  });
};

startServer();
