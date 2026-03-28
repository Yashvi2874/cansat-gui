import React from 'react';
import { useEffect, useState } from 'react';
import { useNavigate } from "react-router-dom"; 
import './Home.css';
import AOS from 'aos';
import 'aos/dist/aos.css';

function Home() {

  const [currentTime, setCurrentTime] = useState(new Date());
  const navigate = useNavigate();

  useEffect(() => {
    AOS.init({ duration: "2000" });

    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
  
    // Cleanup timer on unmount
    return () => clearInterval(timer);
  }, []);

  const handleStartTelemetry = () => {
    localStorage.removeItem("timerData");
    fetch("http://localhost:3000/start-telemetry", { method: "POST" })
      .then(response => response.json())
      .then(data => {
        console.log(data.message);
        navigate("/cansatpage"); // Navigate to Telemetry page
      })
      .catch(error => {
        console.error("Error starting telemetry:", error);
      });
  };

  return (
    <>
        <div className="home__left">   
          <div className="home-content">
            <div className="container-title">
              <div className='team-title' data-aos="zoom-in">Somaiya Space Research Project</div>
              <div className='team-id' data-aos="zoom-in">TEAM ID: 2024-ASI-CANSAT-071</div>
              <button className='start-telemetry' data-aos="zoom-in" onClick={handleStartTelemetry}>Start Telemetry</button>
            </div>
            <div className='date-time' data-aos="slide-up">
              <div>Date - {currentTime.toLocaleDateString()}</div>
              <div>Time - {currentTime.toLocaleTimeString()}</div>
              <div>Time Zone - {Intl.DateTimeFormat().resolvedOptions().timeZone}</div>
            </div>
          </div>
        </div>
    </>
  );
}

export default Home;