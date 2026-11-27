import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import Logo from "./assets/jotto-yellow.svg";
import "./App.css";

const MESSAGE_TYPES = {
  UPDATE_NAME: "UPDATE_NAME",
  UPDATE_TITLE: "UPDATE_TITLE",
  UPDATE_PROMPT: "UPDATE_PROMPT",
  TOGGLE_PROMPT: "TOGGLE_PROMPT",
};

const App = () => {
  const [error, setError] = useState(null);
  const [runningContext, setRunningContext] = useState(null);
  const [connected, setConnected] = useState(false);
  const [userContextStatus, setUserContextStatus] = useState("");
  const [counter, setCounter] = useState(0);
  const [preMeeting, setPreMeeting] = useState(true);
  const [text, setText] = useState("This is an example text");
  const [promptUrl, setPromptUrl] = useState("https://jotto.me/carahsoft");
  const [name, setName] = useState("Jason Van Anden");
  const [title, setTitle] = useState("Software Engineer");
  const [prompt, setPrompt] = useState("What would you like to know about me?");
  const [showPrompt, setShowPrompt] = useState(false);
  const [hasRendered, setHasRendered] = useState(false);
  const [message, setMessage] = useState("");

  const handleConnect = (event) => {
    setConnected(true);
  };

  useEffect(() => {
    async function configureSdk() {
      const configTimer = setTimeout(() => {
        setCounter(counter + 1);
      }, 120 * 60 * 1000);

      try {
        const configResponse = await zoomSdk.config({
          capabilities: [
            "clearWebView",
            "drawWebView",
            "getMeetingContext",
            "runRenderingContext",
            "onSendAppInvitation",
            "onShareApp",
            "onMeeting",
            "connect",
            "onConnect",
            "postMessage",
            "onMessage",
            "sendMessage",
            "authorize",
            "onAuthorized",
            "promptAuthorize",
            "getUserContext",
            "onMyUserContextChange",
            "sendAppInvitation",
          ],
          version: "0.16.25",
        });
        console.log("App configured", configResponse);
        setRunningContext(configResponse.runningContext);
        setUserContextStatus(configResponse.auth.status);
        await zoomSdk.connect();
        zoomSdk.addEventListener("onConnect", handleConnect);
      } catch (error) {
        console.log(error);
        setError("There was an error configuring the JS SDK");
      }
      return () => {
        // Clean up event listeners
        zoomSdk.removeEventListener("onConnect", handleConnect);
        clearTimeout(configTimer);
      };
    }
    configureSdk();
  }, [counter]);

  useEffect(() => {
    if (runningContext === "inCamera") {
      const interval = setInterval(() => {
        setShowPrompt((prev) => !prev);
      }, 5000);

      return () => clearInterval(interval);
    }
  }, [runningContext]);

  const handleInputChange = async (value, type, from = "meeting") => {
    console.log("Sending message:", { type, value });

    try {
      const response = await zoomSdk.postMessage({
        payload: { type, data: value, from },
      });
      console.log("Message sent successfully:", response);
    } catch (error) {
      console.error("Error sending message:", error);
    }

    // Update local state
    switch (type) {
      case MESSAGE_TYPES.UPDATE_NAME:
        setName(value);
        break;
      case MESSAGE_TYPES.UPDATE_TITLE:
        setTitle(value);
        break;
      case MESSAGE_TYPES.UPDATE_PROMPT:
        setPrompt(value);
        break;
      case MESSAGE_TYPES.UPDATE_PROMPT_URL:
        setPromptUrl(value);
        break;
    }
  };
  const handleMessage = (event) => {
    console.log(event);
    try {
      const payload = JSON.parse(event.payload);
      console.log(payload);
      setMessage(payload);
      switch (payload.payload.type) {
        case MESSAGE_TYPES.UPDATE_PROMPT:
          setPrompt(payload.payload.data);
          break;
        case MESSAGE_TYPES.UPDATE_NAME:
          setName(payload.payload.data);
          break;
        case MESSAGE_TYPES.UPDATE_TITLE:
          setTitle(payload.payload.data);
          break;
        case MESSAGE_TYPES.UPDATE_PROMPT_URL:
          setPromptUrl(payload.payload.data);
          break;
      }
    } catch (error) {
      console.error("Error parsing message:", error);
    }

    console.log("Received message event:", event);
  };
  const generateRandomText = () => {
    const randomText =
      Math.random().toString(36).substring(2, 15) +
      Math.random().toString(36).substring(2, 15);
    return randomText;
  };
  useEffect(() => {
    console.log("Running context:", runningContext);
    console.log("Connected:", connected);
    if (runningContext !== null && connected) {
      console.log(`Setting up event listener in ${runningContext} context`);
      zoomSdk.addEventListener("onMessage", handleMessage);
    }
    if (runningContext === "inCamera") {
      zoomSdk.addEventListener("onMessage", handleMessage);
    }

    // return () => {
    //   console.log(`Removing event listener from ${runningContext} context`);
    //   zoomSdk.removeEventListener("onMessage", handleMessage);
    // };
  }, [runningContext, connected]);

  const showMessages = async () => {
    if (!hasRendered) {
      try {
        await zoomSdk.runRenderingContext({
          view: "camera",
        });
        setHasRendered(true);
        setTimeout(async () => {
          await zoomSdk.drawWebView({
            x: 0,
            y: 0,
            width: 1280,
            height: 720,
            zIndex: 100,
          });
          // Send initial values
          if (connected) {
            await zoomSdk.postMessage({
              payload: {
                type: MESSAGE_TYPES.UPDATE_NAME,
                data: name,
              },
            });
            await zoomSdk.postMessage({
              payload: {
                type: MESSAGE_TYPES.UPDATE_TITLE,
                data: title,
              },
            });
            await zoomSdk.postMessage({
              payload: {
                type: MESSAGE_TYPES.UPDATE_PROMPT,
                data: prompt,
              },
            });
          }
        }, 2000);
      } catch (error) {
        console.error("Error showing messages:", error);
      }
    } else {
      try {
        await zoomSdk.drawWebView({
          x: 0,
          y: 0,
          width: 1280,
          height: 720,
          zIndex: 100,
        });
        if (connected) {
          const nameResponse = await zoomSdk.postMessage({
            payload: {
              type: MESSAGE_TYPES.UPDATE_NAME,
              data: name,
            },
          });
          console.log("Name response:", nameResponse);
          const titleResponse = await zoomSdk.postMessage({
            payload: {
              type: MESSAGE_TYPES.UPDATE_TITLE,
              data: title,
            },
          });
          console.log("Title response:", titleResponse);
          await zoomSdk.postMessage({
            payload: {
              type: MESSAGE_TYPES.UPDATE_PROMPT,
              data: prompt,
            },
          });
          console.log("Prompt response:", promptResponse);
        }
      } catch (error) {
        console.error("Error redrawing webview:", error);
      }
    }
  };

  const removeMessages = () => {
    zoomSdk.clearWebView();
  };

  if (error) {
    return <div>Error: {error}</div>;
  }

  return (
    <div>
      {runningContext === "inMeeting" && (
        <div className="form-container">
          <img src={Logo} alt="Logo" className="logo" />
          <h1>Jotto Toolkit</h1>
          <input
            type="text"
            value={name}
            onChange={(e) =>
              handleInputChange(e.target.value, MESSAGE_TYPES.UPDATE_NAME)
            }
            placeholder="Enter name"
            className="input-field"
          />
          <input
            type="text"
            value={title}
            onChange={(e) =>
              handleInputChange(e.target.value, MESSAGE_TYPES.UPDATE_TITLE)
            }
            placeholder="Enter title"
            className="input-field"
          />
          <input
            type="text"
            value={prompt}
            onChange={(e) =>
              handleInputChange(e.target.value, MESSAGE_TYPES.UPDATE_PROMPT)
            }
            placeholder="Enter prompt"
            className="input-field"
          />
          {/* add input for prompturl */}
          <input
            type="text"
            value={promptUrl}
            onChange={(e) =>
              handleInputChange(e.target.value, MESSAGE_TYPES.UPDATE_PROMPT_URL)
            }
            placeholder="Enter prompt url"
            className="input-field"
          />
          <div className="button-container">
            <button onClick={showMessages} className="button button-primary">
              Show Messages
            </button>
            <button onClick={removeMessages} className="button button-danger">
              Remove Messages
            </button>
          </div>
        </div>
      )}

      {runningContext === "inCamera" && (
        <div className="overlay">
          <div className="text-content">
            <div className={`text-slide ${!showPrompt ? "active" : ""}`}>
              <h1 className="name">{name}</h1>
            </div>
            <div className={`text-slide ${showPrompt ? "active" : ""}`}>
              <h1 className="prompt">{prompt}</h1>
            </div>
          </div>
          <div className="share-section">
            <QRCodeSVG
              value={promptUrl}
              size={148}
              bgColor="#FFD700"
              fgColor="#30155a"
              level="H"
              includeMargin={true}
              imageSettings={{
                src: Logo,
                height: 48,
                width: 48,
                excavate: false,
              }}
              className="qr-code"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
