import { useEffect, useRef, useState } from "react";
import {
  Viewer,
  Cartesian3,
  Math as CesiumMath,
  Ion,
  EllipsoidTerrainProvider,
  JulianDate,
  CallbackProperty,
  ClockRange,
  ClockStep,
  HeadingPitchRoll,
  Transforms,
  Quaternion,
  Color,
  HeadingPitchRange,
  GridImageryProvider,
  TileMapServiceImageryProvider,
  buildModuleUrl,
} from "cesium";
import "cesium/Build/Cesium/Widgets/widgets.css";
import AOS from "aos";
import "aos/dist/aos.css";
import AHRS from "ahrs";

// ===== OFFLINE MODE CONFIGURATION =====
// Disable Cesium Ion to prevent any online API calls
Ion.defaultAccessToken = undefined;

// Configure Cesium to use local assets from the dist folder
window.CESIUM_BASE_URL = "/dist";

console.log(
  "🚀 Cesium configured for OFFLINE mode - No internet connection required"
);

const CesiumRocketLaunch = ({ modelPath, streamPath, baseUrl }) => {
  const viewerRef = useRef(null);
  const orbitModeRef = useRef(false);
  const rocketEntityRef = useRef(null);
  const latestPositionRef = useRef(null);
  const latestOrientationRef = useRef(null);
  const smoothedPositionRef = useRef(null);
  const smoothedOrientationRef = useRef(null);
  const velocityRef = useRef(new Cartesian3(0, 0, 0));
  const viewerInstanceRef = useRef(null);
  const lastUpdateRef = useRef(0);
  const lastTickTimeRef = useRef(null);
  const ahrsRef = useRef(null);
  const lastTelemetryTimeRef = useRef(null);
  const [cansatTelemetry, setCansatTelemetry] = useState({});
  const [error, setError] = useState(null);

  const THROTTLE_MS = 200;
  const resolvedBaseUrl = baseUrl || "http://localhost:3000";
  const resolvedStreamPath = streamPath || "/telemetry-stream/cansat";

  // Model-specific settings
  const isCansat = modelPath && modelPath.includes("cansat");
  const modelSettings = {
    scale: isCansat ? 0.3 : 0.03, //Increase to Modfiy size of the model; Rocket:Cansat
    maximumScale: isCansat ? 0.5 : 0.3,
    minimumPixelSize: isCansat ? 0.05 : 0.01,
    stiffness: isCansat ? 12.0 : 8.0,
    dampingRatio: isCansat ? 0.8 : 1.0,
    maxTurnRate: isCansat ? 120 : 90,
    entityName: isCansat ? "CanSat" : "Launch Rocket",
    fallbackDimensions: isCansat
      ? new Cartesian3(2, 2, 4)
      : new Cartesian3(5, 5, 10),
  };

  const updateRocketFromTelemetry = (
    lat,
    lon,
    alt,
    gyroX,
    gyroY,
    gyroZ,
    accelX,
    accelY,
    accelZ,
    timestamp
  ) => {
    const now = Date.now();
    if (now - lastUpdateRef.current < THROTTLE_MS) return;
    lastUpdateRef.current = now;

    if (!ahrsRef.current) {
      console.warn("AHRS not initialized");
      return;
    }

    // Compute time difference for AHRS
    let deltaT = 0;
    if (lastTelemetryTimeRef.current && timestamp) {
      const currentTime = new Date(timestamp).getTime();
      const lastTime = new Date(lastTelemetryTimeRef.current).getTime();
      deltaT = (currentTime - lastTime) / 1000; // Convert ms to seconds
    }
    lastTelemetryTimeRef.current = timestamp;

    // Convert gyro from deg/s to rad/s
    let gx = gyroX * (Math.PI / 180);
    let gy = gyroY * (Math.PI / 180);
    let gz = gyroZ * (Math.PI / 180);

    // Normalize accelerometer (assume in g)
    let ax = accelX;
    let ay = accelY;
    let az = accelZ;
    const accelNorm = Math.sqrt(ax * ax + ay * ay + az * az);
    if (accelNorm > 0) {
      ax /= accelNorm;
      ay /= accelNorm;
      az /= accelNorm;
    }

    // Update AHRS without magnetometer data
    ahrsRef.current.update(gx, gy, gz, ax, ay, az, 0, 0, 0, deltaT);

    // Get Euler angles in radians
    const angles = ahrsRef.current.getEulerAngles();

    const pos = Cartesian3.fromDegrees(lon, lat, alt);
    latestPositionRef.current = pos;

    const hpr = new HeadingPitchRoll(angles.heading, angles.pitch, angles.roll);
    const orientation = Transforms.headingPitchRollQuaternion(pos, hpr);
    latestOrientationRef.current = orientation;
  };

  useEffect(() => {
    AOS.init({ duration: 2000 });

    // Initialize AHRS
    ahrsRef.current = new AHRS({
      sampleInterval: 20, // Assuming 50Hz telemetry; adjust if needed
      algorithm: "Madgwick",
      beta: 0.4,
      doInitialisation: true,
    });

    const eventSource = new EventSource(
      `${resolvedBaseUrl}${resolvedStreamPath}`
    );

    eventSource.onmessage = (event) => {
      try {
        const parsedData = JSON.parse(event.data);
        console.log("Received SSE data:", parsedData);

        const payload =
          parsedData && parsedData.telemetry
            ? parsedData.telemetry
            : parsedData;

        const lat = payload.lat ?? payload.latitude;
        const lon = payload.long ?? payload.lon ?? payload.longitude;
        const alt = payload.alt ?? payload.altitude ?? payload.alt_m;
        const gyroX = payload.gyroX;
        const gyroY = payload.gyroY;
        const gyroZ = payload.gyroZ;
        const accelX = payload.accelerometerX;
        const accelY = payload.accelerometerY;
        const accelZ = payload.accelerometerZ;
        const timestamp = payload.timestamp;

        const missingFields = [];
        if (lat === undefined) missingFields.push("lat");
        if (lon === undefined) missingFields.push("long");
        if (alt === undefined) missingFields.push("alt");
        if (gyroX === undefined) missingFields.push("gyroX");
        if (gyroY === undefined) missingFields.push("gyroY");
        if (gyroZ === undefined) missingFields.push("gyroZ");
        if (accelX === undefined) missingFields.push("accelerometerX");
        if (accelY === undefined) missingFields.push("accelerometerY");
        if (accelZ === undefined) missingFields.push("accelerometerZ");
        if (timestamp === undefined) missingFields.push("timestamp");

        const parsedLat = parseFloat(lat);
        const parsedLon = parseFloat(lon);
        const parsedAlt = parseFloat(alt);
        const parsedGyroX = parseFloat(gyroX);
        const parsedGyroY = parseFloat(gyroY);
        const parsedGyroZ = parseFloat(gyroZ);
        const parsedAccelX = parseFloat(accelX);
        const parsedAccelY = parseFloat(accelY);
        const parsedAccelZ = parseFloat(accelZ);

        const invalidFields = [];
        if (isNaN(parsedLat)) invalidFields.push("lat");
        if (isNaN(parsedLon)) invalidFields.push("long");
        if (isNaN(parsedAlt)) invalidFields.push("alt");
        if (isNaN(parsedGyroX)) invalidFields.push("gyroX");
        if (isNaN(parsedGyroY)) invalidFields.push("gyroY");
        if (isNaN(parsedGyroZ)) invalidFields.push("gyroZ");
        if (isNaN(parsedAccelX)) invalidFields.push("accelerometerX");
        if (isNaN(parsedAccelY)) invalidFields.push("accelerometerY");
        if (isNaN(parsedAccelZ)) invalidFields.push("accelerometerZ");

        if (missingFields.length > 0 || invalidFields.length > 0) {
          console.warn("Telemetry values not received:", {
            missingFields,
            invalidFields,
            data: parsedData,
          });
          return;
        }

        setCansatTelemetry({
          lat,
          lon,
          alt,
          gyroX,
          gyroY,
          gyroZ,
          gyroAccelerometerX: accelX,
          gyroAccelerometerY: accelY,
          gyroAccelerometerZ: accelZ,
          timestamp,
        });
        updateRocketFromTelemetry(
          parsedLat,
          parsedLon,
          parsedAlt,
          parsedGyroX,
          parsedGyroY,
          parsedGyroZ,
          parsedAccelX,
          parsedAccelY,
          parsedAccelZ,
          timestamp
        );
      } catch (error) {
        console.error("Error parsing SSE data:", error);
        setError("Failed to process telemetry data");
      }
    };

    eventSource.onerror = (error) => {
      console.error("SSE Error:", error);
      eventSource.close();
    };

    return () => {
      eventSource.close();
    };
  }, []);

  const metersToLongitudeDegrees = (meters, latitudeDegrees) =>
    meters / (111320 * Math.cos(CesiumMath.toRadians(latitudeDegrees)));
  const metersToLatitudeDegrees = (meters) => meters / 110540;

  useEffect(() => {
    if (!viewerRef.current) {
      console.error("Viewer container not found");
      setError("Viewer container not found");
      return;
    }

    let viewer;
    try {
      // ===== OFFLINE VIEWER CONFIGURATION =====
      viewer = new Viewer(viewerRef.current, {
        // Use offline ellipsoid terrain (no external terrain data required)
        terrainProvider: new EllipsoidTerrainProvider(),

        // Disable all online services and UI controls
        baseLayerPicker: false, // Prevents online imagery selection
        geocoder: false, // Geocoder requires online service
        homeButton: true, // Keep home button (works offline)
        sceneModePicker: true, // Keep scene mode picker (works offline)
        navigationHelpButton: true, // Keep help button (works offline)

        // Animation and timeline controls
        shouldAnimate: true,
        timeline: true,
        animation: true,
      });
      viewerInstanceRef.current = viewer;

      // ===== REMOVE DEFAULT IMAGERY LAYERS =====
      // Remove default online imagery layers that try to fetch from Ion
      viewer.imageryLayers.removeAll();

      // ===== ADD NATURAL EARTH II OFFLINE IMAGERY =====
      // Natural Earth II textures from Cesium's bundled assets
      // Use async/await pattern for proper error handling
      TileMapServiceImageryProvider.fromUrl(
        import.meta.env.DEV
          ? "/node_modules/cesium/Build/Cesium/Assets/Textures/NaturalEarthII"
          : "/Assets/Textures/NaturalEarthII",
        {
          fileExtension: "jpg",
          maximumLevel: 2,
        }
      )
        .then((imageryProvider) => {
          viewer.imageryLayers.addImageryProvider(imageryProvider);
          console.log(
            "✅ Natural Earth II imagery loaded successfully (offline)"
          );
        })
        .catch((error) => {
          console.error("Failed to load Natural Earth II:", error);
          // Fallback to grid if it fails
          const gridImagery = new GridImageryProvider({
            cells: 16,
            color: Color.fromCssColorString("#4a90e2"),
            glowColor: Color.fromCssColorString("#ffffff"),
            backgroundColor: Color.TRANSPARENT,
            glowWidth: 1,
          });
          viewer.imageryLayers.addImageryProvider(gridImagery);
          console.log("⚠️ Natural Earth II failed, using grid fallback");
        });
    } catch (error) {
      console.error("Failed to initialize Cesium Viewer:", error);
      setError("Failed to initialize Cesium Viewer");
      return;
    }

    // ===== GLOBE APPEARANCE CONFIGURATION =====
    // Base color (shows if imagery doesn't load)
    viewer.scene.globe.baseColor = Color.fromCssColorString("#1a4d7a");
    viewer.scene.globe.show = true;
    viewer.scene.globe.enableLighting = true; // Lighting for 3D depth

    // Scene settings for realistic appearance
    viewer.scene.skyAtmosphere.show = true;
    viewer.scene.sun.show = true;
    viewer.scene.fog.enabled = false; // Disable fog for clarity

    console.log(
      "✅ Earth globe configured with offline Natural Earth II textures"
    );

    // OSM buildings removed - requires Cesium Ion (online service)
    // Running in complete offline mode

    const launchLat = 26.720333;
    const launchLon = 84.303806;

    const initialPos = Cartesian3.fromDegrees(launchLon, launchLat, 1000);
    latestPositionRef.current = initialPos;
    const initialHpr = new HeadingPitchRoll(0, 0, 0);
    latestOrientationRef.current = Transforms.headingPitchRollQuaternion(
      initialPos,
      initialHpr
    );
    smoothedPositionRef.current = initialPos.clone();
    smoothedOrientationRef.current = latestOrientationRef.current;
    lastTickTimeRef.current = JulianDate.now();

    const start = JulianDate.now();
    const durationSeconds = 180;
    const stop = JulianDate.addSeconds(
      start,
      durationSeconds,
      new JulianDate()
    );

    viewer.clock.startTime = start.clone();
    viewer.clock.stopTime = stop.clone();
    viewer.clock.currentTime = start.clone();
    viewer.clock.clockRange = ClockRange.CLAMPED;
    viewer.clock.multiplier = 1;
    viewer.clock.clockStep = ClockStep.SYSTEM_CLOCK_MULTIPLIER;

    let rocketEntity;
    try {
      console.log(
        "Loading model from:",
        modelPath
        // modelPath || "./../../public/assets/cansat+3d+model.glb"
      );
      rocketEntity = viewer.entities.add({
        id: "rocket",
        name: modelSettings.entityName,
        position: new CallbackProperty(
          () => smoothedPositionRef.current,
          false
        ),
        orientation: new CallbackProperty(
          () => smoothedOrientationRef.current,
          false
        ),
        model: {
          uri: modelPath,
          // uri:modelPath ||"./../../public/assets/cansat+3d+modelcansat+3d+model.glb",
          minimumPixelSize: modelSettings.minimumPixelSize,
          maximumScale: modelSettings.maximumScale,
          scale: modelSettings.scale,
          silhouetteSize: 0,
        },
      });
      rocketEntityRef.current = rocketEntity;
    } catch (error) {
      console.error("Error adding rocket entity:", error);
      rocketEntity = viewer.entities.add({
        id: "rocket",
        name: `${modelSettings.entityName} (Fallback)`,
        position: new CallbackProperty(
          () => smoothedPositionRef.current,
          false
        ),
        orientation: new CallbackProperty(
          () => smoothedOrientationRef.current,
          false
        ),
        box: {
          dimensions: modelSettings.fallbackDimensions,
          material: Color.RED,
        },
      });
      rocketEntityRef.current = rocketEntity;
      setError("Failed to load rocket model; using fallback");
    }

    const initialCameraPos = Cartesian3.fromDegrees(launchLon, launchLat, 8000);
    viewer.camera.setView({
      destination: initialCameraPos,
      orientation: {
        heading: CesiumMath.toRadians(0),
        pitch: CesiumMath.toRadians(-45),
        roll: 0,
      },
    });

    viewer
      .flyTo(rocketEntity, {
        duration: 2,
        offset: new HeadingPitchRange(0, CesiumMath.toRadians(-30), 1000),
      })
      .then(() => {
        viewer.trackedEntity = rocketEntity;
      })
      .catch((error) => {
        console.error("Error flying to rocket entity:", error);
        setError("Failed to track rocket");
      });

    let orbitHeading = 200;
    const orbitRadiusMeters = 5;
    const orbitSpeed = CesiumMath.toRadians(1);

    const onTickHandler = (clock) => {
      const now = clock.currentTime;

      // Physics-based smoothing (critically damped spring) for position
      if (smoothedPositionRef.current && latestPositionRef.current) {
        const prevTime = lastTickTimeRef.current || now;
        const dt = Math.max(
          0.000001,
          JulianDate.secondsDifference(now, prevTime)
        );
        lastTickTimeRef.current = now.clone();

        const stiffness = modelSettings.stiffness;
        const dampingRatio = modelSettings.dampingRatio;
        const damping = 2.0 * Math.sqrt(stiffness) * dampingRatio;

        const error = new Cartesian3();
        Cartesian3.subtract(
          latestPositionRef.current,
          smoothedPositionRef.current,
          error
        );

        const accel = new Cartesian3(
          stiffness * error.x - damping * velocityRef.current.x,
          stiffness * error.y - damping * velocityRef.current.y,
          stiffness * error.z - damping * velocityRef.current.z
        );

        velocityRef.current = new Cartesian3(
          velocityRef.current.x + accel.x * dt,
          velocityRef.current.y + accel.y * dt,
          velocityRef.current.z + accel.z * dt
        );
        smoothedPositionRef.current = new Cartesian3(
          smoothedPositionRef.current.x + velocityRef.current.x * dt,
          smoothedPositionRef.current.y + velocityRef.current.y * dt,
          smoothedPositionRef.current.z + velocityRef.current.z * dt
        );

        if (smoothedOrientationRef.current && latestOrientationRef.current) {
          const dot = Math.abs(
            Quaternion.dot(
              smoothedOrientationRef.current,
              latestOrientationRef.current
            )
          );
          const clampedDot = Math.min(1.0, Math.max(-1.0, dot));
          const angle = 2.0 * Math.acos(clampedDot);

          const maxRadiansPerSecond = CesiumMath.toRadians(
            modelSettings.maxTurnRate
          );
          const step =
            angle > 0.0001
              ? Math.min(1.0, (maxRadiansPerSecond * dt) / angle)
              : 1.0;

          const newOri = new Quaternion();
          Quaternion.slerp(
            smoothedOrientationRef.current,
            latestOrientationRef.current,
            step,
            newOri
          );
          smoothedOrientationRef.current = newOri;
        }
      }

      if (orbitModeRef.current) {
        const pos = smoothedPositionRef.current || latestPositionRef.current;
        if (pos) {
          orbitHeading += orbitSpeed / 60.0;
          const cartographic = Cesium.Cartographic.fromCartesian(pos);
          const latDeg = CesiumMath.toDegrees(cartographic.latitude);
          const lonDeg = CesiumMath.toDegrees(cartographic.longitude);

          const camLon =
            lonDeg +
            metersToLongitudeDegrees(
              Math.cos(orbitHeading) * orbitRadiusMeters,
              latDeg
            );
          const camLat =
            latDeg +
            metersToLatitudeDegrees(
              Math.sin(orbitHeading) * (orbitRadiusMeters * 0.2)
            );
          const camAlt = cartographic.height + 2000;

          viewer.camera.setView({
            destination: Cartesian3.fromDegrees(camLon, camLat, camAlt),
            orientation: {
              heading: CesiumMath.toRadians(180),
              pitch: CesiumMath.toRadians(-10),
              roll: 0,
            },
          });
        }
      }
      viewer.scene.requestRender();
    };

    viewer.clock.onTick.addEventListener(onTickHandler);

    const keyHandler = (evt) => {
      if (evt.key === "o" || evt.key === "O") {
        orbitModeRef.current = !orbitModeRef.current;
        viewer.trackedEntity = orbitModeRef.current ? undefined : rocketEntity;
        viewer.scene.requestRender();
      }
    };
    window.addEventListener("keydown", keyHandler);

    return () => {
      window.removeEventListener("keydown", keyHandler);
      viewer.clock.onTick.removeEventListener(onTickHandler);
      if (
        viewerInstanceRef.current &&
        !viewerInstanceRef.current.isDestroyed()
      ) {
        viewerInstanceRef.current.destroy();
      }
    };
  }, []);

  if (error) {
    return <div style={{ color: "red", padding: "20px" }}>Error: {error}</div>;
  }

  return <div ref={viewerRef} style={{ width: "100%", height: "115vh" }} />;
};

export default CesiumRocketLaunch;
