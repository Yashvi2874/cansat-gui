import React, { useState, useEffect } from "react";
import "./FlightSoftwareState.css";

const FlightSoftwareState = ({ currentState, mode }) => {
  const [activeState, setActiveState] = useState(1); // Track the active state number

  useEffect(() => {
    if (currentState) {
      // Convert the currentState to a number if it's a string
      const stateNumber =
        typeof currentState === "string"
          ? parseInt(currentState, 10)
          : currentState;
      if (!isNaN(stateNumber) && stateNumber >= 1 && stateNumber <= 6) {
        setActiveState(stateNumber);
      }
    }
  }, [currentState]);

  // Map numbers to state names
  const getStateName = (number) => {
    const states = {
      1: "LAUNCH PAD",
      2: "ASCENT",
      3: "CANSAT DEPLOY",
      4: "DESCENT",
      5: "PARACHUTE_RELEASE",
      6: "LANDED",
    };
    return states[number] || "UNKNOWN";
  };

  // Create array of state numbers
  const stateNumbers = [1, 2, 3, 4, 5, 6];

  return (
    <div className="flight-software-state">
      <h2>Flight Software State</h2>
      {stateNumbers.map((number) => (
        <button key={number} className={activeState === number ? "active" : ""}>
          {getStateName(number)}
        </button>
      ))}
    </div>
  );
};

export default FlightSoftwareState;