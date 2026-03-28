import React, { useRef, useState, useEffect, useMemo } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  useGLTF,
  PerspectiveCamera,
  OrbitControls,
  Line,
} from "@react-three/drei";
import * as THREE from "three";

// RocketModel – unchanged
function RocketModel({ roll, pitch, heading, model }) {
  const rocketRef = useRef();
  const { scene } = useGLTF(model || "/assets/cansat.glb"); // Provide a default model path

  useFrame(() => {
    if (rocketRef.current && scene) {
      const euler = new THREE.Euler(
        THREE.MathUtils.degToRad(pitch),
        THREE.MathUtils.degToRad(heading),
        THREE.MathUtils.degToRad(roll),
        "YXZ"
      );
      rocketRef.current.setRotationFromEuler(euler);
    }
  });

  // Don't render primitive if scene is not available
  if (!scene) return null;

  return <primitive ref={rocketRef} object={scene} scale={0.005} />;
}

// ProgrammaticNavballSphere – Remove Text components that might be causing the issue
function ProgrammaticNavballSphere() {
  const radius = 10;
  const lineSegments = 64;

  const equatorPoints = useMemo(() => {
    const points = [];
    for (let i = 0; i <= lineSegments; i++) {
      const angle = (i / lineSegments) * Math.PI * 2;
      points.push(
        new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius)
      );
    }
    return points;
  }, [radius, lineSegments]);

  const meridianPoints = useMemo(() => {
    const points = [];
    for (let i = 0; i <= lineSegments; i++) {
      const angle = (i / lineSegments) * Math.PI * 2;
      points.push(
        new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0)
      );
    }
    return points;
  }, [radius, lineSegments]);

  return (
    <group>
      <Line points={equatorPoints} color="gray" lineWidth={1} />
      <Line points={meridianPoints} color="gray" lineWidth={1} />
      <Line
        points={meridianPoints}
        color="gray"
        lineWidth={1}
        rotation={[0, Math.PI / 2, 0]}
      />
      {/* Removed Text components that might be causing the error */}
    </group>
  );
}

// New: Orientation Updater Component (must be inside Canvas)
function OrientationUpdater({ sensorData, setOrientation }) {
  const lastTimeRef = useRef(performance.now());

  useFrame(() => {
    const now = performance.now();
    const dt = (now - lastTimeRef.current) / 1000;
    lastTimeRef.current = now;

    if (dt <= 0) return;

    const { gyroX, gyroY, gyroZ, accX, accY, accZ } = sensorData;

    // Normalize accelerometer
    const accMag = Math.sqrt(accX * accX + accY * accY + accZ * accZ);
    if (accMag === 0) return;

    const ax = accX / accMag;
    const ay = accY / accMag;
    const az = accZ / accMag;

    // Accelerometer-based roll and pitch
    const accRoll = Math.atan2(ay, az) * THREE.MathUtils.RAD2DEG;
    const accPitch =
      Math.atan2(-ax, Math.sqrt(ay * ay + az * az)) * THREE.MathUtils.RAD2DEG;

    // Complementary filter
    const alpha = 0.98;
    const prevRoll = sensorData.prevRoll || 0;
    const prevPitch = sensorData.prevPitch || 0;

    const gyroRollDeg = prevRoll + gyroX * dt;
    const gyroPitchDeg = prevPitch + gyroY * dt;

    const roll = alpha * gyroRollDeg + (1 - alpha) * accRoll;
    const pitch = alpha * gyroPitchDeg + (1 - alpha) * accPitch;
    const heading = (sensorData.prevHeading || 0) + gyroZ * dt;

    setOrientation({ roll, pitch, heading });

    // Store previous values for next frame
    sensorData.prevRoll = roll;
    sensorData.prevPitch = pitch;
    sensorData.prevHeading = heading;
  });

  return null;
}

// Main Navball Component
function Navball({
  source = "cansat",
  model = "/assets/cansat.glb",
  size = "400px",
}) {
  const [sensorData, setSensorData] = useState({
    gyroX: 0,
    gyroY: 0,
    gyroZ: 0,
    accX: 0,
    accY: 0,
    accZ: 0,
    prevRoll: 0,
    prevPitch: 0,
    prevHeading: 0,
  });

  const [orientation, setOrientation] = useState({
    roll: 0,
    pitch: 0,
    heading: 0,
  });

  // SSE connection
  useEffect(() => {
    const eventSource = new EventSource(
      `http://localhost:3000/telemetry-stream/${source}`
    );

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        setSensorData((prev) => ({
          ...prev,
          gyroX: parseFloat(data.gyroX) || 0,
          gyroY: parseFloat(data.gyroY) || 0,
          gyroZ: parseFloat(data.gyroZ) || 0,
          accX: parseFloat(data.accelerometerX) || 0,
          accY: parseFloat(data.accelerometerY) || 0,
          accZ: parseFloat(data.accelerometerZ) || 0,
        }));
      } catch (err) {
        console.error("Error parsing SSE data:", err);
      }
    };

    eventSource.onerror = (err) => {
      console.error("EventSource failed:", err);
      eventSource.close();
    };

    return () => eventSource.close();
  }, [source]); // source is now properly defined as a prop

  return (
    <div style={{ width: "100%", height: size, background: "#222" }}>
      <Canvas>
        <PerspectiveCamera makeDefault position={[12, 20, 10]} fov={75} />
        <OrbitControls enableZoom={false} enablePan={false} />
        <ambientLight intensity={1.5} />
        <directionalLight position={[10, 15, 5]} intensity={2.5} />

        <ProgrammaticNavballSphere />

        <RocketModel
          roll={orientation.roll}
          pitch={orientation.pitch}
          heading={orientation.heading}
          model={model}
        />

        {/* This is now inside Canvas */}
        <OrientationUpdater
          sensorData={sensorData}
          setOrientation={setOrientation}
        />
      </Canvas>
    </div>
  );
}

export default Navball;
