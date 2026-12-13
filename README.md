# My Companion API

A simple web service and developer console for generating API keys, managing credits, and sending chat prompts to `/v1/chat`.

## Quick Setup (6 Steps)

1. **Install Node.js**
   Download and install the LTS version of [Node.js](https://nodejs.org/) on your laptop, then restart your terminal.

2. **Get the Project Files**
   Download or clone the repository onto your machine and open the project folder in your code editor or terminal.

3. **Install Dependencies**
   Run the following command inside the project folder to install the required packages:
   ```bash
   npm install

4. Configure Environment Variables
Create a file named .env in the root of the project folder and add your API key configuration:

Code snippet
PORT=3000
GEMINI_API_KEY=your_api_key_here

5. Start the Server
Run the server from your terminal:

Bash
node server.js

Open the Console & Test
Open http://localhost:3000 in your browser, create an API key in the dashboard, and send a test prompt in the Test /v1/chat Endpoint section.
