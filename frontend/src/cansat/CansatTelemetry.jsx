import React from "react";
import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../navbar/Navbar.jsx";
import "./CansatTelemetry.css";
import FlightSoftwareState from "../flightsoftware/FlightSoftwareState.jsx";
import AOS from "aos";
import "aos/dist/aos.css";
import { Line } from "react-chartjs-2";
import {
  Chart as ChartJS,
  LineElement,
  CategoryScale,
  LinearScale,
  PointElement,
  Title,
  Tooltip,
  Legend,
  ScatterController,
} from "chart.js";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import markerIconPng from "leaflet/dist/images/marker-icon.png";
import markerShadowPng from "leaflet/dist/images/marker-shadow.png";
import ReactECharts from "echarts-for-react";
import * as echarts from "echarts";
import "echarts-gl";
import Map from "../Simulation/Simulation.jsx";
// import Navball from "../Navball/Navball.jsx";

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIconPng,
  iconRetinaUrl: markerIconPng,
  shadowUrl: markerShadowPng,
});

ChartJS.register(
  LineElement,
  CategoryScale,
  LinearScale,
  PointElement,
  Title,
  Tooltip,
  Legend,
  ScatterController
);

if (typeof window !== "undefined") {
  import("echarts-gl")
    .then((echartsGL) => {
      if (echartsGL && echartsGL.default) {
        echarts.use(echartsGL.default);
      } else if (echartsGL && typeof echartsGL === "object") {
        echarts.use(echartsGL);
      }
    })
    .catch((error) => {
      console.warn("Failed to load ECharts GL:", error);
    });
}

function Cansat() {
  const [cansatTelemetry, setCansatTelemetry] = useState({});
  const [currentPayloadState, setCurrentPayloadState] = useState("");
  const [telemetryCansatHistory, setTelemetryCansatHistory] = useState([]);
  const [recentCommand, setRecentCommand] = useState("");
  const [cesiumLoaded, setCesiumLoaded] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [expandedChartType, setExpandedChartType] = useState(null);
  const [isTelemetryTableOpen, setIsTelemetryTableOpen] = useState(false);
  const [telemetryTableData, setTelemetryTableData] = useState([]);
  const [maxTableEntries, setMaxTableEntries] = useState(5000); // Configurable limit for performance
  const [isTelemetryActive, setIsTelemetryActive] = useState(true);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [pendingCommand, setPendingCommand] = useState("");
  const [timer, setTimer] = useState(0);
  const [isTimerRunning, setIsTimerRunning] = useState(true);
  const [windowSize, setWindowSize] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });
  const [gridScale, setGridScale] = useState({
    xInterval: null,
    yInterval: null,
    xUnit: "s",
    yUnit: "unit",
  });
  const timerRef = useRef(timer);
  timerRef.current = timer;
  const isTimerRunningRef = useRef(isTimerRunning);
  isTimerRunningRef.current = isTimerRunning;
  const modalChartRef = useRef(null);
  const chartRefs = {
    accelerometer: useRef(),
    temp: useRef(),
    press: useRef(),
    gyro: useRef(),
    trajectory3D: useRef(),
    avgVel: useRef(),
  };
  const mapRefs = {
    gnssMap: useRef(),
    trajectoryMap: useRef(),
    modalGnssMap: useRef(),
  };

  // Update map markers when telemetry changes
  useEffect(() => {
    const updateMapMarkers = () => {
      // Update card map
      if (mapRefs.gnssMap.current && mapRefs.gnssMap.current.contentWindow) {
        mapRefs.gnssMap.current.contentWindow.postMessage(
          {
            type: "updateLocation",
            lat: cansatTelemetry.lat || 26,
            lng: cansatTelemetry.long || 84,
            timestamp: cansatTelemetry.timestamp || new Date().toISOString(),
          },
          "*"
        );
      }
      // Update modal map
      if (
        mapRefs.modalGnssMap.current &&
        mapRefs.modalGnssMap.current.contentWindow
      ) {
        mapRefs.modalGnssMap.current.contentWindow.postMessage(
          {
            type: "updateLocation",
            lat: cansatTelemetry.lat || 26,
            lng: cansatTelemetry.long || 84,
            timestamp: cansatTelemetry.timestamp || new Date().toISOString(),
          },
          "*"
        );
      }
    };

    // Update markers when telemetry changes
    if (cansatTelemetry.lat && cansatTelemetry.long) {
      updateMapMarkers();
    }
  }, [
    cansatTelemetry.lat,
    cansatTelemetry.long,
    cansatTelemetry.alt,
    cansatTelemetry.timestamp,
  ]);

  // Heartbeat: push latest coordinates to iframes every 2 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      const payload = {
        type: "updateLocation",
        lat: cansatTelemetry.lat || 26,
        lng: cansatTelemetry.long || 84,
        timestamp: cansatTelemetry.timestamp || new Date().toISOString(),
      };

      if (mapRefs.gnssMap.current && mapRefs.gnssMap.current.contentWindow) {
        try {
          mapRefs.gnssMap.current.contentWindow.postMessage(payload, "*");
        } catch {}
      }
      if (
        mapRefs.modalGnssMap.current &&
        mapRefs.modalGnssMap.current.contentWindow
      ) {
        try {
          mapRefs.modalGnssMap.current.contentWindow.postMessage(payload, "*");
        } catch {}
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [cansatTelemetry.lat, cansatTelemetry.long, cansatTelemetry.timestamp]);

  useEffect(() => {
    AOS.init({ duration: "2000" });

    const fetchHistoricalData = async () => {
      try {
        const response = await fetch("http://localhost:3000/api/telemetry");
        if (response.ok) {
          const historicalData = await response.json();
          const sortedData = historicalData.reverse();
          setTelemetryCansatHistory(sortedData);

          // Populate table with historical data (most recent first)
          setTelemetryTableData(sortedData.slice(0, maxTableEntries));
        } else if (response.status === 401) {
          console.warn(
            "Telemetry API returned 401 - continuing without historical data"
          );
        } else {
          console.error("Failed to fetch historical data:", response.status);
        }
      } catch (error) {
        console.error("Error fetching historical data:", error);
      }
    };

    fetchHistoricalData();

    const eventSource = new EventSource(
      "http://localhost:3000/telemetry-stream/cansat"
    );

    eventSource.onerror = (error) => {
      console.warn(
        "EventSource connection error - attempting to reconnect:",
        error
      );
      eventSource.close();
      setTimeout(() => {
        // Retry connection after delay
      }, 5000);
    };

    eventSource.onmessage = (event) => {
      try {
        const parsedData = JSON.parse(event.data);

        if (parsedData.telemetry) {
          setCansatTelemetry(parsedData.telemetry);

          setTelemetryCansatHistory((prevHistory) => {
            const updatedHistory = [...prevHistory, parsedData.telemetry];
            return updatedHistory;
          });

          // Prepend new data to table
          setTelemetryTableData((prevData) => {
            const newData = [parsedData.telemetry, ...prevData];
            // Keep only the most recent entries for performance
            return newData.slice(0, maxTableEntries);
          });

          let stateValue = parsedData.telemetry.state;
          if (
            typeof stateValue === "string" &&
            !isNaN(parseInt(stateValue, 10))
          ) {
            stateValue = parseInt(stateValue, 10);
          }
          setCurrentPayloadState(stateValue);
        }
      } catch (error) {
        console.error("Error parsing SSE data:", error);
      }
    };

    return () => {
      eventSource.close();
    };
  }, []);

  // ESC key functionality
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        if (isModalOpen) {
          closeModal();
        } else if (isTelemetryTableOpen) {
          setIsTelemetryTableOpen(false);
        } else if (showConfirmDialog) {
          setShowConfirmDialog(false);
          setPendingCommand("");
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isModalOpen, isTelemetryTableOpen, showConfirmDialog]);

  useEffect(() => {
    const savedTimerData = localStorage.getItem("timerData");
    if (savedTimerData) {
      const {
        timer: savedTimer,
        timestamp,
        isRunning,
      } = JSON.parse(savedTimerData);
      setIsTimerRunning(isRunning);
      if (isRunning) {
        const elapsedSeconds = Math.floor((Date.now() - timestamp) / 1000);
        setTimer(savedTimer + elapsedSeconds);
      } else {
        setTimer(savedTimer);
      }
    }

    const handleBeforeUnload = () => {
      localStorage.setItem(
        "timerData",
        JSON.stringify({
          timer: timerRef.current,
          timestamp: Date.now(),
          isRunning: isTimerRunningRef.current,
        })
      );
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, []);

  useEffect(() => {
    let interval;
    if (isTimerRunning) {
      interval = setInterval(() => {
        setTimer((prevTimer) => prevTimer + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isTimerRunning]);

  // Update table data when maxTableEntries changes (only for historical data)
  useEffect(() => {
    if (telemetryCansatHistory.length > 0 && telemetryTableData.length === 0) {
      setTelemetryTableData(telemetryCansatHistory.slice(0, maxTableEntries));
    }
  }, [maxTableEntries]);

  useEffect(() => {
    if (isModalOpen && expandedChartType === "gnssMap") {
      const iframe = mapRefs.modalGnssMap.current;
      if (iframe && iframe.contentWindow) {
        try {
          iframe.contentWindow.postMessage(
            {
              type: "updateLocation",
              lat: cansatTelemetry.lat || 26,
              lng: cansatTelemetry.long || 84,
              timestamp: cansatTelemetry.timestamp || new Date().toISOString(),
            },
            "*"
          );
        } catch {}
      }
    }
  }, [isModalOpen, expandedChartType]);

  // Handle window resize for responsive trajectory chart
  useEffect(() => {
    const handleResize = () => {
      setWindowSize({ width: window.innerWidth, height: window.innerHeight });
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Calculate grid scale from actual chart instance
  useEffect(() => {
    if (
      isModalOpen &&
      modalChartRef.current &&
      expandedChartType &&
      expandedChartType !== "gnss" &&
      expandedChartType !== "simulation3D" &&
      expandedChartType !== "trajectory3D"
    ) {
      // Wait for chart to fully render
      setTimeout(() => {
        try {
          // Access the chart instance from react-chartjs-2
          const chartInstance =
            modalChartRef.current?.chart || modalChartRef.current;

          if (chartInstance && chartInstance.scales) {
            const xScale = chartInstance.scales.x;
            const yScale = chartInstance.scales.y;

            if (xScale && yScale && xScale.ticks && yScale.ticks) {
              // Get the actual tick values from the rendered chart
              const xTicks = xScale.ticks
                .map((t) => parseFloat(t.value))
                .filter((v) => !isNaN(v))
                .sort((a, b) => a - b);
              const yTicks = yScale.ticks
                .map((t) => parseFloat(t.value))
                .filter((v) => !isNaN(v))
                .sort((a, b) => a - b);

              if (xTicks.length >= 2 && yTicks.length >= 2) {
                // Calculate the interval between consecutive ticks
                const xInterval = xTicks[1] - xTicks[0];
                const yInterval = yTicks[1] - yTicks[0];

                const xUnit =
                  expandedChartType === "temperature" ||
                  expandedChartType === "pressure"
                    ? "m"
                    : "s";
                const yUnit =
                  expandedChartType === "accelerometer"
                    ? "m/s²"
                    : expandedChartType === "avgVel"
                    ? "m/s"
                    : expandedChartType === "gyro"
                    ? "°/s"
                    : expandedChartType === "altitude"
                    ? "m"
                    : expandedChartType === "temperature"
                    ? "°C"
                    : expandedChartType === "pressure"
                    ? "hPa"
                    : "unit";

                setGridScale({ xInterval, yInterval, xUnit, yUnit });
              }
            }
          }
        } catch (error) {
          console.error("Error calculating grid scale:", error);
        }
      }, 100); // Small delay to ensure chart is rendered
    }
  }, [isModalOpen, expandedChartType, telemetryCansatHistory.length]);

  const downloadChart = (chartRef, filename) => {
    if (!chartRef.current) {
      console.error("Chart ref is not available.");
      return;
    }

    console.log("Downloading chart:", filename);
    console.log("Chart ref:", chartRef.current);

    // Handle ECharts
    if (typeof chartRef.current.getEchartsInstance === "function") {
      console.log("Detected ECharts instance");
      const echartsInstance = chartRef.current.getEchartsInstance();
      const url = echartsInstance.getDataURL({
        type: "png",
        pixelRatio: 2,
        backgroundColor: "#201f1f",
      });
      const link = document.createElement("a");
      link.download = `${filename}.png`;
      link.href = url;
      link.click();
      return;
    }

    // Handle Chart.js
    let chartInstance = null;

    if (chartRef.current.toBase64Image) {
      chartInstance = chartRef.current;
    } else if (chartRef.current.chart && chartRef.current.chart.toBase64Image) {
      chartInstance = chartRef.current.chart;
    } else if (
      chartRef.current.chartInstance &&
      chartRef.current.chartInstance.toBase64Image
    ) {
      chartInstance = chartRef.current.chartInstance;
    }

    if (chartInstance && chartInstance.canvas) {
      const newCanvas = document.createElement("canvas");
      newCanvas.width = chartInstance.canvas.width;
      newCanvas.height = chartInstance.canvas.height;
      const newCtx = newCanvas.getContext("2d");

      newCtx.fillStyle = "#201f1f"; // Modal background color
      newCtx.fillRect(0, 0, newCanvas.width, newCanvas.height);

      newCtx.drawImage(chartInstance.canvas, 0, 0);

      const url = newCanvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = `${filename}.png`;
      link.href = url;
      link.click();
    } else {
      console.error("Chart instance not found or canvas not available");
      console.error("chartRef.current:", chartRef.current);
    }
  };

  const downloadAllCharts = () => {
    downloadChart(chartRefs.accelerometer, "accelerometer");
    downloadChart(chartRefs.temp, "temperature_vs_altitude");
    downloadChart(chartRefs.press, "pressure_vs_altitude");
    downloadChart(chartRefs.alt, "altitude");
    downloadChart(chartRefs.gyro, "gyro_spin_rate");
    downloadChart(chartRefs.avgVel, "avg_velocity");
  };

  const calculateAverage = (metric) => {
    const values = telemetryCansatHistory
      .map((item) => item[metric])
      .filter((val) => val !== undefined);
    if (values.length === 0) return 0;
    const total = values.reduce((sum, value) => sum + value, 0);
    return total / values.length;
  };

  const formatValue = (value, decimals = 2) => {
    if (!value) return "N/A";
    return typeof value === "string"
      ? parseFloat(value).toFixed(decimals)
      : value.toFixed(decimals);
  };

  const getStateName = (stateValue) => {
    const stateMap = {
      1: "Launch Pad",
      2: "Ascent",
      3: "CANSAT Deploy",
      4: "Descent",
      5: "Parachute Release",
      6: "Landed",
    };
    return stateMap[stateValue] || stateValue || "N/A";
  };

  // Function to get axis scale information for modal charts
  const getAxisScaleInfo = (chartType) => {
    // Use actual grid scale from rendered chart if available
    if (gridScale.xInterval !== null && gridScale.yInterval !== null) {
      const formatInterval = (value) => {
        if (value === 0 || !isFinite(value)) return "0";
        if (value >= 100) return value.toFixed(0);
        if (value >= 10) return value.toFixed(0);
        if (value >= 1) return value.toFixed(1);
        if (value >= 0.1) return value.toFixed(2);
        return value.toFixed(3);
      };

      return (
        <>
          <span>Scale:</span>
          <span>
            On X-axis: 1 unit = {formatInterval(gridScale.xInterval)}
            {gridScale.xUnit}
          </span>
          <span>
            On Y-axis: 1 unit = {formatInterval(gridScale.yInterval)}
            {gridScale.yUnit}
          </span>
        </>
      );
    }

    // Fallback while chart is rendering
    return (
      <>
        <span>Scale:</span>
        <span>On X-axis: 1 unit = Calculating...</span>
        <span>On Y-axis: 1 unit = Calculating...</span>
      </>
    );
  };

  const getChartOptions = (chartType, data = null) => {
    const yAxisScale = data
      ? calculateYAxisScale(chartType, data)
      : { min: undefined, max: undefined };
    const legendFontSize = chartType === "accelerometer" ? 6 : 8;
    const legendBoxSize = chartType === "accelerometer" ? 4 : 6;

    return {
      responsive: true,
      aspectRatio: 1.3, // Make charts wider
      backgroundColor: "#2a2a2a", // Darker background for better contrast
      plugins: {
        legend: {
          display: true,
          position: "bottom",
          labels: {
            usePointStyle: true,
            pointStyle: "circle",
            boxWidth: legendBoxSize,
            boxHeight: legendBoxSize,
            padding: 3,
            margin: 3,
            font: {
              size: legendFontSize,
            },
            color: "#ffffff", // White text for legends
          },
        },
      },
      layout: {
        padding: {
          bottom: 25,
          left: 20,
          right: 20,
          top: 15,
        },
      },
      scales: {
        x: {
          title: {
            display: true,
            text: "Time (s)",
            font: {
              size: 12,
            },
            color: "#ffffff",
          },
          ticks: {
            display: true,
            font: {
              size: 10,
            },
            color: "#ffffff",
            // Ensure uniform tick spacing
            autoSkip: true,
            maxTicksLimit: 8,
            // Align ticks to grid lines
            align: "center",
          },
          grid: {
            display: true,
            color: "rgba(255, 255, 255, 0.1)",
            lineWidth: 1,
            drawBorder: true,
            drawOnChartArea: true,
            drawTicks: true,
            // Faint light gray dashed lines
            borderDash: [5, 5],
            borderDashOffset: 0,
          },
        },
        y: {
          title: {
            display: true,
            text: getYAxisLabel(chartType),
            font: {
              size: 12,
            },
            color: "#ffffff",
          },
          min: yAxisScale.min,
          max: yAxisScale.max,
          ticks: {
            display: true,
            font: {
              size: 10,
            },
            color: "#ffffff",
            // Ensure uniform tick spacing
            autoSkip: true,
            maxTicksLimit: 8,
            align: "center",
          },
          grid: {
            display: true,
            color: "rgba(255, 255, 255, 0.1)",
            lineWidth: 1,
            drawBorder: true,
            drawOnChartArea: true,
            drawTicks: true,
            // Faint light gray dashed lines
            borderDash: [5, 5],
            borderDashOffset: 0,
          },
        },
      },
    };
  };

  const getScatterChartOptions = (chartType, data = null) => {
    const yAxisScale = data
      ? calculateYAxisScale(chartType, data)
      : { min: undefined, max: undefined };
    const xAxisScale = data
      ? calculateXAxisScale(data)
      : { min: undefined, max: undefined };

    return {
      responsive: true,
      aspectRatio: 1.3, // Make charts wider
      backgroundColor: "#2a2a2a", // Darker background for better contrast
      plugins: {
        legend: {
          display: true,
          position: "bottom",
          labels: {
            usePointStyle: true,
            pointStyle: "circle",
            boxWidth: 6,
            boxHeight: 6,
            padding: 3,
            margin: 3,
            font: {
              size: 8,
            },
            color: "#ffffff", // White text for legends
          },
        },
      },
      layout: {
        padding: {
          bottom: 25,
          left: 20,
          right: 20,
          top: 15,
        },
      },
      scales: {
        x: {
          type: "linear",
          title: {
            display: true,
            text: "Altitude (m)",
            font: {
              size: 12,
            },
            color: "#ffffff",
          },
          min: undefined, // Allow dynamic scaling for negative values
          max: undefined,
          ticks: {
            display: true,
            font: {
              size: 10,
            },
            color: "#ffffff",
            // Ensure uniform tick spacing
            autoSkip: true,
            maxTicksLimit: 8,
            // Align ticks to grid lines
            align: "center",
          },
          grid: {
            display: true,
            color: "rgba(255, 255, 255, 0.1)",
            lineWidth: 1,
            drawBorder: true,
            drawOnChartArea: true,
            drawTicks: true,
            // Faint light gray dashed lines
            borderDash: [5, 5],
            borderDashOffset: 0,
          },
        },
        y: {
          title: {
            display: true,
            text: getYAxisLabel(chartType),
            font: {
              size: 12,
            },
            color: "#ffffff",
          },
          min: yAxisScale.min,
          max: yAxisScale.max,
          ticks: {
            display: true,
            font: {
              size: 10,
            },
            color: "#ffffff",
            // Ensure uniform tick spacing
            autoSkip: true,
            maxTicksLimit: 8,
            align: "center",
          },
          grid: {
            display: true,
            color: "rgba(255, 255, 255, 0.1)",
            lineWidth: 1,
            drawBorder: true,
            drawOnChartArea: true,
            drawTicks: true,
            // Faint light gray dashed lines
            borderDash: [5, 5],
            borderDashOffset: 0,
          },
        },
      },
    };
  };

  // Chart options without legend for single-value charts
  const getChartOptionsNoLegend = (chartType, data = null) => {
    const yAxisScale = data
      ? calculateYAxisScale(chartType, data)
      : { min: undefined, max: undefined };

    // Special handling for altitude chart to ensure proper grid spacing
    if (chartType === "altitude") {
      return {
        responsive: true,
        aspectRatio: 1.3, // Make charts wider
        backgroundColor: "#2a2a2a", // Darker background for better contrast
        plugins: {
          legend: {
            display: false,
          },
        },
        layout: {
          padding: {
            bottom: 15,
            left: 20,
            right: 20,
            top: 15,
          },
        },
        scales: {
          x: {
            title: {
              display: true,
              text: "Time (s)",
              font: {
                size: 12,
              },
              color: "#ffffff",
            },
            ticks: {
              display: true,
              font: {
                size: 10,
              },
              color: "#ffffff",
              autoSkip: true,
              maxTicksLimit: 8,
              align: "center",
            },
            grid: {
              display: true,
              color: "rgba(255, 255, 255, 0.1)",
              lineWidth: 1,
              drawBorder: true,
              drawOnChartArea: true,
              drawTicks: true,
              borderDash: [5, 5],
              borderDashOffset: 0,
            },
          },
          y: {
            title: {
              display: true,
              text: "Altitude (m)",
              font: {
                size: 12,
              },
              color: "#ffffff",
            },
            min: undefined,
            max: undefined,
            ticks: {
              display: true,
              font: {
                size: 10,
              },
              color: "#ffffff",
              autoSkip: true,
              maxTicksLimit: 8,
              align: "center",
            },
            grid: {
              display: true,
              color: "rgba(255, 255, 255, 0.1)",
              lineWidth: 1,
              drawBorder: true,
              drawOnChartArea: true,
              drawTicks: true,
              borderDash: [5, 5],
              borderDashOffset: 0,
            },
          },
        },
      };
    }

    return {
      responsive: true,
      aspectRatio: 1.3, // Make charts wider
      backgroundColor: "#2a2a2a", // Darker background for better contrast
      plugins: {
        legend: {
          display: false,
        },
      },
      layout: {
        padding: {
          bottom: 25,
          left: 20,
          right: 20,
          top: 15,
        },
      },
      scales: {
        x: {
          title: {
            display: true,
            text: "Time (s)",
            font: {
              size: 12,
            },
            color: "#ffffff",
          },
          ticks: {
            display: true,
            font: {
              size: 10,
            },
            color: "#ffffff",
            // Ensure uniform tick spacing
            autoSkip: true,
            maxTicksLimit: 8,
            // Align ticks to grid lines
            align: "center",
          },
          grid: {
            display: true,
            color: "rgba(255, 255, 255, 0.1)",
            lineWidth: 1,
            drawBorder: true,
            drawOnChartArea: true,
            drawTicks: true,
            // Faint light gray dashed lines
            borderDash: [5, 5],
            borderDashOffset: 0,
          },
        },
        y: {
          title: {
            display: true,
            text: getYAxisLabel(chartType),
            font: {
              size: 12,
            },
            color: "#ffffff",
          },
          min: yAxisScale.min,
          max: yAxisScale.max,
          ticks: {
            display: true,
            font: {
              size: 10,
            },
            color: "#ffffff",
            // Ensure uniform tick spacing
            autoSkip: true,
            maxTicksLimit: 8,
            align: "center",
          },
          grid: {
            display: true,
            color: "rgba(255, 255, 255, 0.1)",
            lineWidth: 1,
            drawBorder: true,
            drawOnChartArea: true,
            drawTicks: true,
            // Faint light gray dashed lines
            borderDash: [5, 5],
            borderDashOffset: 0,
          },
        },
      },
    };
  };

  // Chart options without legend for scatter charts
  const getScatterChartOptionsNoLegend = (chartType, data = null) => {
    const yAxisScale = data
      ? calculateYAxisScale(chartType, data)
      : { min: undefined, max: undefined };
    const xAxisScale = data
      ? calculateXAxisScale(data)
      : { min: undefined, max: undefined };

    return {
      responsive: true,
      aspectRatio: 1.3, // Make charts wider
      backgroundColor: "#2a2a2a", // Darker background for better contrast
      plugins: {
        legend: {
          display: false,
        },
      },
      layout: {
        padding: {
          bottom: 25,
          left: 20,
          right: 20,
          top: 15,
        },
      },
      scales: {
        x: {
          type: "linear",
          title: {
            display: true,
            text: "Altitude (m)",
            font: {
              size: 12,
            },
            color: "#ffffff",
          },
          min: 0, // Start x-axis from 0
          ticks: {
            display: true,
            font: {
              size: 10,
            },
            color: "#ffffff",
            // Ensure uniform tick spacing
            autoSkip: true,
            maxTicksLimit: 8,
            // Align ticks to grid lines
            align: "center",
          },
          grid: {
            display: true,
            color: "rgba(255, 255, 255, 0.1)",
            lineWidth: 1,
            drawBorder: true,
            drawOnChartArea: true,
            drawTicks: true,
            // Faint light gray dashed lines
            borderDash: [5, 5],
            borderDashOffset: 0,
          },
        },
        y: {
          title: {
            display: true,
            text: getYAxisLabel(chartType),
            font: {
              size: 12,
            },
            color: "#ffffff",
          },
          min: yAxisScale.min,
          max: yAxisScale.max,
          ticks: {
            display: true,
            font: {
              size: 10,
            },
            color: "#ffffff",
            // Ensure uniform tick spacing
            autoSkip: true,
            maxTicksLimit: 8,
            align: "center",
          },
          grid: {
            display: true,
            color: "rgba(255, 255, 255, 0.1)",
            lineWidth: 1,
            drawBorder: true,
            drawOnChartArea: true,
            drawTicks: true,
            // Faint light gray dashed lines
            borderDash: [5, 5],
            borderDashOffset: 0,
          },
        },
      },
    };
  };

  const getDisplayData = (data, limit = 1000) => {
    if (data.length <= limit) return data;
    return data.slice(-limit);
  };

  const getYAxisLabel = (chartType) => {
    switch (chartType) {
      case "accelerometer":
        return "Acceleration (m/s²)";
      case "gyro":
        return "Angular Velocity (rad/s)";
      case "altitude":
        return "Altitude (m)";
      case "velocity":
        return "Velocity (m/s)";
      case "temperature":
        return "Temperature (°C)";
      case "pressure":
        return "Pressure (hPa)";
      case "voltage":
        return "Voltage (V)";
      case "gyroSpinRate":
        return "Gyro Spin Rate (rad/s)";
      default:
        return "Value";
    }
  };

  // Calculate proper scale for y-axis based on data
  const calculateYAxisScale = (chartType) => {
    switch (chartType) {
      case "accelerometer":
        return { min: undefined, max: undefined };
      case "gyro":
        return { min: undefined, max: undefined };
      case "altitude":
        return { min: undefined, max: undefined };
      case "velocity":
        return { min: undefined, max: undefined };
      case "temperature":
        return { min: undefined, max: undefined };
      case "pressure":
        return { min: undefined, max: undefined };
      case "voltage":
        return { min: undefined, max: undefined };
      case "gyroSpinRate":
        return { min: undefined, max: undefined };
      default:
        return { min: undefined, max: undefined };
    }
  };

  // Calculate proper scale for x-axis based on data
  const calculateXAxisScale = (data) => {
    if (!data || !data.datasets || data.datasets.length === 0)
      return { min: undefined, max: undefined };

    let allValues = [];

    // Extract all x values from the datasets
    data.datasets.forEach((dataset) => {
      if (dataset.data && Array.isArray(dataset.data)) {
        allValues = allValues.concat(
          dataset.data.filter(
            (val) => val !== null && val !== undefined && !isNaN(val)
          )
        );
      }
    });

    if (allValues.length === 0) return { min: undefined, max: undefined };

    const min = Math.min(...allValues);
    const max = Math.max(...allValues);

    // For time-based data, use integer rounding for cleaner ticks
    const roundedMin = Math.floor(min);
    const roundedMax = Math.ceil(max);

    // Add small padding for better visualization
    const range = roundedMax - roundedMin;
    const padding = Math.max(range * 0.05, 1); // At least 1 unit padding

    return {
      min: roundedMin - padding,
      max: roundedMax + padding,
    };
  };

  const getAllData = (data) => {
    return data;
  };

  const generateTimeLabels = () => {
    const displayData = getDisplayData(telemetryCansatHistory);
    // Show time in seconds (1s, 2s, 3s, etc.)
    return displayData.map((data, index) => `${index + 1}s`);
  };

  const generateAltitudeLabels = () => {
    const displayData = getDisplayData(telemetryCansatHistory);
    return displayData.map((data) => parseFloat(data?.altitude) || 0);
  };

  const AccelerometerData = {
    labels: generateTimeLabels(),
    datasets: [
      {
        label: "Accel X (m/s²)",
        data: getDisplayData(telemetryCansatHistory).map(
          (data) => parseFloat(data?.accelerometerX) || 0
        ),
        fill: false,
        borderColor: "#ff6363", // Red
        tension: 0.1,
        borderWidth: 1,
        pointRadius: 2,
        pointBackgroundColor: "#ff6363",
      },
      {
        label: "Accel Y (m/s²)",
        data: getDisplayData(telemetryCansatHistory).map(
          (data) => parseFloat(data?.accelerometerY) || 0
        ),
        fill: false,
        borderColor: "#5ce1e6", // Light Blue/Cyan
        tension: 0.1,
        borderWidth: 1,
        pointRadius: 2,
        pointBackgroundColor: "#5ce1e6",
      },
      {
        label: "Accel Z (m/s²)",
        data: getDisplayData(telemetryCansatHistory).map(
          (data) => parseFloat(data?.accelerometerZ) || 0
        ),
        fill: false,
        borderColor: "#4a90e2", // Dark Blue
        tension: 0.1,
        borderWidth: 1,
        pointRadius: 2,
        pointBackgroundColor: "#4a90e2",
      },
    ],
  };

  const AvgVel = {
    labels: generateTimeLabels(),
    datasets: [
      {
        label: "Avg Acceleration (m/s²)",
        data: getDisplayData(telemetryCansatHistory).map(
          (data) => parseFloat(data?.avgVel) || 0
        ),
        fill: true,
        borderColor: "#ffa500", // Yellow/Orange
        backgroundColor: "rgba(255, 165, 0, 0.1)",
        tension: 0.1,
        borderWidth: 1,
        pointRadius: 2,
        pointBackgroundColor: "#ffa500",
      },
    ],
  };

  const Temp = {
    datasets: [
      {
        label: "Temperature (°C)",
        data: getDisplayData(telemetryCansatHistory).map((data, index) => ({
          x: parseFloat(data?.altitude) || 0,
          y: parseFloat(data?.temperature) || 0,
        })),
        fill: false,
        borderColor: "#ff6363", // Red
        tension: 0.1,
        borderWidth: 1,
        pointRadius: 3,
        pointBackgroundColor: "#ff6363",
        showLine: false,
      },
    ],
  };

  const Press = {
    datasets: [
      {
        label: "Pressure (hPa)",
        data: getDisplayData(telemetryCansatHistory).map((data, index) => ({
          x: parseFloat(data?.altitude) || 0,
          y: parseFloat(data?.pressure) || 0,
        })),
        fill: false,
        borderColor: "#9b59b6", // Purple
        tension: 0.1,
        borderWidth: 1,
        pointRadius: 3,
        pointBackgroundColor: "#9b59b6",
        showLine: false,
      },
    ],
  };

  const Alt = {
    labels: generateTimeLabels(),
    datasets: [
      {
        label: "Altitude (m)",
        data: getDisplayData(telemetryCansatHistory).map(
          (data) => parseFloat(data?.altitude) || 0
        ),
        fill: true,
        borderColor: "#9b59b6", // Purple
        backgroundColor: "rgba(155, 89, 182, 0.1)",
        tension: 0.1,
        borderWidth: 1,
        pointRadius: 2,
        pointBackgroundColor: "#9b59b6",
      },
    ],
  };

  const Gyro = {
    labels: generateTimeLabels(),
    datasets: [
      {
        label: "Gyro X (°/s)",
        data: getDisplayData(telemetryCansatHistory).map(
          (data) => parseFloat(data?.gyroX) || 0
        ),
        fill: false,
        borderColor: "#ff6363", // Red
        tension: 0.1,
        borderWidth: 1,
        pointRadius: 2,
        pointBackgroundColor: "#ff6363",
      },
      {
        label: "Gyro Y (°/s)",
        data: getDisplayData(telemetryCansatHistory).map(
          (data) => parseFloat(data?.gyroY) || 0
        ),
        fill: false,
        borderColor: "#5ce1e6", // Light Blue/Cyan
        tension: 0.1,
        borderWidth: 1,
        pointRadius: 2,
        pointBackgroundColor: "#5ce1e6",
      },
      {
        label: "Gyro Z (°/s)",
        data: getDisplayData(telemetryCansatHistory).map(
          (data) => parseFloat(data?.gyroZ) || 0
        ),
        fill: false,
        borderColor: "#4a90e2", // Dark Blue
        tension: 0.1,
        borderWidth: 1,
        pointRadius: 2,
        pointBackgroundColor: "#4a90e2",
      },
    ],
  };

  const getTrajectoryOptions = () => {
    const isSmallScreen = windowSize.width < 768;
    const nameFontSize = isSmallScreen ? 8 : 12;
    const labelFontSize = isSmallScreen ? 6 : 10;

    console.log("Trajectory data points:", telemetryCansatHistory.length);
    console.log("Sample data:", telemetryCansatHistory.slice(0, 3));

    return {
      backgroundColor: "#201f1f",
      tooltip: { trigger: "item" },
      xAxis3D: {
        type: "value",
        name: "Latitude",
        nameTextStyle: {
          color: "#fff",
          fontSize: nameFontSize,
        },
        axisLine: { lineStyle: { color: "#fff" } },
        axisLabel: {
          color: "#fff",
          fontSize: labelFontSize,
        },
      },
      yAxis3D: {
        type: "value",
        name: "Longitude",
        nameTextStyle: {
          color: "#fff",
          fontSize: nameFontSize,
        },
        axisLine: { lineStyle: { color: "#fff" } },
        axisLabel: {
          color: "#fff",
          fontSize: labelFontSize,
        },
      },
      zAxis3D: {
        type: "value",
        name: "Altitude (m)",
        nameTextStyle: {
          color: "#fff",
          fontSize: nameFontSize,
        },
        axisLine: { lineStyle: { color: "#fff" } },
        axisLabel: {
          color: "#fff",
          fontSize: labelFontSize,
        },
      },
      grid3D: {
        top: "-10%",
        left: "5%",
        boxWidth: 200,
        boxDepth: 150,
        light: { main: { intensity: 1.2 }, ambient: { intensity: 0.3 } },
        viewControl: {
          projection: "perspective",
          alpha: 20,
          beta: 30,
          distance: 300,
        },
      },
      series: [
        {
          type: "line3D",
          data: telemetryCansatHistory.map((d) => [d.lat, d.long, d.altitude]),
          lineStyle: {
            width: 3,
            color: "#0f0", // Green trajectory
          },
          effect: {
            show: true,
            trailWidth: 3,
            trailLength: 0.2,
            trailOpacity: 0.5,
            trailColor: "#0f0",
          },
        },
      ],
    };
  };

  const openModal = (chartType) => {
    setExpandedChartType(chartType);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setExpandedChartType(null);
  };

  const getChartDataAndOptions = (chartType) => {
    switch (chartType) {
      case "trajectory":
        return {
          data: null,
          options: null,
          title: "Real-time Trajectory",
          filename: "3d_trajectory",
        };
      case "altitude":
        return {
          data: Alt,
          options: getChartOptionsNoLegend("altitude", Alt),
          title: "Altitude Chart",
          filename: "altitude",
        };
      case "accelerometer":
        return {
          data: AccelerometerData,
          options: getChartOptions("accelerometer", AccelerometerData),
          title: "Accelerometer",
          filename: "accelerometer",
        };
      case "avgVel":
        return {
          data: AvgVel,
          options: getChartOptionsNoLegend("velocity", AvgVel),
          title: "Average Velocity",
          filename: "avg_velocity",
        };
      case "gyro":
        return {
          data: Gyro,
          options: getChartOptions("gyro", Gyro),
          title: "Gyro",
          filename: "gyro",
        };
      case "temperature":
        return {
          data: Temp,
          options: getScatterChartOptions("temperature", Temp),
          title: "Temperature vs Altitude",
          filename: "temperature_vs_altitude",
        };
      case "pressure":
        return {
          data: Press,
          options: getScatterChartOptions("pressure", Press),
          title: "Pressure vs Altitude",
          filename: "pressure_vs_altitude",
        };
      case "gnssMap":
        return {
          data: null,
          options: null,
          title: "GNSS Map",
          filename: "gnss_map",
        };
      case "simulation3D":
        return {
          data: null,
          options: null,
          title: "3D Simulation",
          filename: "3d_simulation",
        };
      default:
        return {
          data: Alt,
          options: getChartOptionsNoLegend("altitude"),
          title: "Chart",
          filename: "chart",
        };
    }
  };

  const sendCommand = (command) => {
    // Handle special commands
    if (command === "set_time_0") {
      setPendingCommand(command);
      setShowConfirmDialog(true);
      return;
    }

    if (command === "stop_telemetry" || command === "resume_telemetry") {
      handleTelemetryToggle(command);
      return;
    }

    // Send other commands directly
    executeCommand(command);
  };

  const executeCommand = (command) => {
    fetch("http://localhost:3000/command", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command }),
    })
      .then((response) => response.json())
      .then((data) => {
        if (data.success) {
          setRecentCommand(command);
        } else {
          console.error("Error sending command:", data.error);
        }
      })
      .catch((error) => console.error("Error sending command:", error));
  };

  const handleTelemetryToggle = (command) => {
    const newState = command === "stop_telemetry" ? false : true;
    setIsTelemetryActive(newState);
    setIsTimerRunning(newState);
    setRecentCommand(command);

    // Send command to server
    executeCommand(command);
  };

  const handleConfirmDialog = (confirmed) => {
    setShowConfirmDialog(false);
    const commandToProcess = pendingCommand;
    setPendingCommand(""); // Clear pending command immediately

    if (confirmed) {
      // User clicked "Yes", proceed with the command.
      if (commandToProcess === "set_time_0") {
        // Reset frontend state
        setTelemetryCansatHistory([]);
        setTelemetryTableData([]);
        setTimer(0);
        setIsTimerRunning(true);

        setRecentCommand("Set Time 0 - Data Cleared");

        // Send the 'set_time_0' command to server
        fetch("http://localhost:3000/command", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ command: commandToProcess, deleteAll: true }),
        })
          .then((response) => response.json())
          .then((data) => {
            if (data.success) {
              // Update the sent count after successful reset
              setCansatTelemetry((prev) => ({
                ...prev,
                received: 0,
              }));
              // The backend will handle resetting counters and broadcasting updated telemetry
              // We don't need to manually update the received count here
              console.log("set_time_0 command processed successfully");
            } else {
              console.error(
                "Error sending set_time_0 command:",
                data.error || data.message
              );
            }
          })
          .catch((error) =>
            console.error("Error sending set_time_0 command:", error)
          );
      }
    } else {
      // User clicked "No". Per user request, this should still count as a sent packet.
      // We send a special command that the backend will only use to increment the sent counter.
      console.log(
        `Command '${commandToProcess}' cancelled by user, but counting as sent packet.`
      );

      fetch("http://localhost:3000/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: "ack_cancel" }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (!data.success) {
            console.error(
              "Error sending ack_cancel command:",
              data.error || data.message
            );
          }
        })
        .catch((error) =>
          console.error("Error sending ack_cancel command:", error)
        );
    }
  };

  const resetTimer = () => {
    setIsTimerRunning(true);
    setTimer(0);
    localStorage.removeItem("timerData");
  };

  const defaultPosition = [26.720333, 84.303806];
  const launchSitePosition = [26.720333, 84.303806];

  const isValidPosition =
    cansatTelemetry.lat &&
    cansatTelemetry.long &&
    !isNaN(Number(cansatTelemetry.lat)) &&
    !isNaN(Number(cansatTelemetry.long));

  const position = isValidPosition
    ? [parseFloat(cansatTelemetry.lat), parseFloat(cansatTelemetry.long)]
    : launchSitePosition;

  console.log("Map position:", position);

  return (
    <>
      <div className="cansat-page">
        <div className="dashboard">
          <Navbar />
          <div className="dashboard-main">
            <div className="left-section" data-aos="slide-right">
              <div className="gnss-box">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    width: "100%",
                  }}
                >
                  <div style={{ width: "30px" }}></div>
                  <h2 style={{ textAlign: "center", flex: 1, margin: 0 }}>
                    GNSS
                  </h2>
                  <div
                    style={{
                      display: "flex",
                      gap: "0px",
                      width: "28px",
                      justifyContent: "flex-end",
                    }}
                  >
                    <button
                      className="download-chart-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        openModal("gnssMap");
                      }}
                      title="Expand Map"
                      style={{ fontSize: "16px" }}
                    >
                      ⛶
                    </button>
                  </div>
                </div>
                <p className="gnss-data">
                  GPS: Lat: {formatValue(cansatTelemetry.lat, 6)}, Long:{" "}
                  {formatValue(cansatTelemetry.long, 6)}
                  <br />
                  NAVIC: Lat: {formatValue(cansatTelemetry.navicLat, 6)}, Long:{" "}
                  {formatValue(cansatTelemetry.navicLong, 6)}
                </p>
                <div
                  className="map-container"
                  onClick={() => openModal("gnssMap")}
                  style={{ cursor: "pointer" }}
                >
                  <iframe
                    key={`card-gnss-${cansatTelemetry.lat || 26}-${
                      cansatTelemetry.long || 84
                    }`}
                    title="GNSS Map"
                    width="100%"
                    height="100%"
                    frameBorder="0"
                    src={`http://localhost:3000/map-with-marker`}
                    ref={mapRefs.gnssMap}
                  />
                </div>
              </div>
              <div className="gnss-box">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    width: "100%",
                  }}
                >
                  <div style={{ width: "30px" }}></div>
                  <h2
                    style={{
                      textAlign: "center",
                      flex: 1,
                      margin: 0,
                      color: "#fff",
                    }}
                  >
                    Real-time Trajectory
                  </h2>
                  <div
                    style={{
                      display: "flex",
                      gap: "0px",
                      width: "56px",
                      justifyContent: "flex-end",
                    }}
                  >
                    <button
                      className="download-chart-btn"
                      onClick={() =>
                        downloadChart(chartRefs.trajectory3D, "3d_trajectory")
                      }
                      title="Download Chart"
                    >
                      ↓
                    </button>
                    <button
                      className="download-chart-btn"
                      onClick={() => openModal("trajectory")}
                      title="Expand Chart"
                      style={{ fontSize: "16px" }}
                    >
                      ⛶
                    </button>
                  </div>
                </div>
                <div
                  className="trajectory-container"
                  onClick={() => openModal("trajectory")}
                  style={{ cursor: "pointer" }}
                >
                  <ReactECharts
                    ref={chartRefs.trajectory3D}
                    option={getTrajectoryOptions()}
                    style={{ height: "240px", width: "100%" }}
                  />
                </div>
              </div>
              <div className="gnss-box">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    width: "100%",
                  }}
                >
                  <div style={{ width: "30px" }}></div>
                  <h2 style={{ textAlign: "center", flex: 1, margin: 0 }}>
                    3D Simulation
                  </h2>
                  <div
                    style={{
                      display: "flex",
                      gap: "0px",
                      width: "30px",
                      justifyContent: "flex-end",
                    }}
                  >
                    <button
                      className="download-chart-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        openModal("simulation3D");
                      }}
                      title="Expand Simulation"
                      style={{ fontSize: "16px" }}
                    >
                      ⛶
                    </button>
                  </div>
                </div>
                <div
                  className="map-container"
                  id="cesiumContainer"
                  style={{ height: "170px", width: "100%", cursor: "pointer" }}
                  onClick={() => openModal("simulation3D")}
                >
                  <Map modelPath={"/assets/cansat.glb"} />
                </div>
              </div>
            </div>

            <div className="middle-section">
              <div className="dashboard-header" data-aos="zoom-in">
                <h1 className="project-title">
                  Somaiya Space Research Project
                </h1>
                <h2 className="team-id2">TEAM ID: 2024-ASI-CANSAT-071</h2>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "20px",
                    width: "100%",
                  }}
                >
                  <div className="timestamp">
                    {cansatTelemetry.timestamp || "Time Stamp: N/A"}
                  </div>
                  <button
                    className="telemetryLog"
                    onClick={() => setIsTelemetryTableOpen(true)}
                  >
                    Telemetry Data
                  </button>
                  <div className="timer-controls">
                    <span>T + {timer}s</span>
                    <button
                      style={{
                        background: "none",
                        border: "none",
                        color: "#5ce1e6",
                        fontSize: "20px",
                        cursor: "pointer",
                        marginTop: "-5px",
                      }}
                      onClick={() => setIsTimerRunning((prev) => !prev)}
                      title={isTimerRunning ? "Pause Timer" : "Resume Timer"}
                    >
                      {isTimerRunning ? "❚❚" : "▶"}
                    </button>
                    <button
                      style={{
                        background: "none",
                        border: "none",
                        color: "#fe8383",
                        fontSize: "20px",
                        cursor: "pointer",
                        marginTop: "-1px",
                        marginLeft: "5px",
                      }}
                      onClick={resetTimer}
                      title="Reset Timer"
                    >
                      ⟳
                    </button>
                  </div>
                </div>
              </div>
              <div
                className="inertial-gyro"
                data-aos="slide-up"
                style={{ height: "100%", marginTop: "0px" }}
              >
                <div
                  className="alt-temp-pressure"
                  style={{ margin: "0 !important" }}
                >
                  <div
                    className="altitude-box"
                    style={{ marginBottom: "-30px", height: "280px" }}
                  >
                    <div
                      style={{
                        position: "relative",
                        width: "100%",
                        textAlign: "center",
                        marginBottom: "0px",
                      }}
                    >
                      <h2 style={{ marginRight: "100px", margin: "5px 0" }}>
                        Accelerometer
                      </h2>
                      <div
                        style={{
                          position: "absolute",
                          right: 0,
                          top: "50%",
                          transform: "translateY(-50%)",
                          display: "flex",
                          gap: "15px",
                        }}
                      >
                        <button
                          className="download-chart-btn"
                          onClick={() =>
                            downloadChart(
                              chartRefs.accelerometer,
                              "accelerometer"
                            )
                          }
                          title="Download Chart"
                        >
                          ↓
                        </button>
                        <button
                          className="download-chart-btn"
                          onClick={() => openModal("accelerometer")}
                          title="Expand Chart"
                          style={{ fontSize: "16px" }}
                        >
                          ⛶
                        </button>
                      </div>
                    </div>
                    <div
                      className="inertial-data-graph"
                      onClick={() => openModal("accelerometer")}
                      style={{ cursor: "pointer", height: "230px" }}
                    >
                      <p style={{ margin: "-25px 0 0 0", fontSize: "14px" }}>
                        X: {cansatTelemetry.accelerometerX || "N/A"}, Y:{" "}
                        {cansatTelemetry.accelerometerY || "N/A"}, Z:{" "}
                        {cansatTelemetry.accelerometerZ || "N/A"}
                      </p>
                      <Line
                        ref={chartRefs.accelerometer}
                        data={AccelerometerData}
                        options={getChartOptions(
                          "accelerometer",
                          AccelerometerData
                        )}
                        redraw={false}
                        style={{ height: "270px", width: "100%" }}
                      />
                    </div>
                  </div>
                  <div
                    className="temperature-box"
                    style={{ marginBottom: "-30px", height: "280px" }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        width: "100%",
                        marginBottom: "0px",
                      }}
                    >
                      <div style={{ width: "56px" }}></div>
                      <h2
                        style={{
                          textAlign: "center",
                          flex: 1,
                          margin: "5px 0",
                        }}
                      >
                        Avg Velocity
                      </h2>
                      <div
                        style={{
                          display: "flex",
                          gap: "0px",
                          width: "56px",
                          justifyContent: "flex-end",
                        }}
                      >
                        <button
                          className="download-chart-btn"
                          onClick={() =>
                            downloadChart(chartRefs.avgVel, "avg_velocity")
                          }
                          title="Download Chart"
                        >
                          ↓
                        </button>
                        <button
                          className="download-chart-btn"
                          onClick={() => openModal("avgVel")}
                          title="Expand Chart"
                          style={{ fontSize: "16px" }}
                        >
                          ⛶
                        </button>
                      </div>
                    </div>
                    <p style={{ margin: "2px 0", fontSize: "14px" }}>
                      {cansatTelemetry.avgVel || "N/A"} m/s
                    </p>
                    <div
                      onClick={() => openModal("avgVel")}
                      style={{ cursor: "pointer", height: "230px" }}
                    >
                      <Line
                        ref={chartRefs.avgVel}
                        data={AvgVel}
                        options={getChartOptionsNoLegend("velocity", AvgVel)}
                        redraw={false}
                        style={{ height: "270px", width: "100%" }}
                      />
                    </div>
                  </div>
                  <div
                    className="pressure-box"
                    style={{ marginBottom: "-30px", height: "280px" }}
                  >
                    <div
                      style={{
                        position: "relative",
                        width: "100%",
                        textAlign: "center",
                        marginBottom: "0px",
                      }}
                    >
                      <h2 style={{ margin: "0px 0" }}>Gyro</h2>
                      <div
                        style={{
                          position: "absolute",
                          right: 0,
                          top: "50%",
                          transform: "translateY(-50%)",
                          display: "flex",
                          gap: "8px",
                        }}
                      >
                        <button
                          className="download-chart-btn"
                          onClick={() => downloadChart(chartRefs.gyro, "gyro")}
                          title="Download Chart"
                        >
                          ↓
                        </button>
                        <button
                          className="download-chart-btn"
                          onClick={() => openModal("gyro")}
                          title="Expand Chart"
                          style={{ fontSize: "16px" }}
                        >
                          ⛶
                        </button>
                      </div>
                    </div>
                    <p style={{ margin: "2px 0", fontSize: "14px" }}>
                      X: {cansatTelemetry.gyroX || "N/A"}, Y:{" "}
                      {cansatTelemetry.gyroY || "N/A"}, Z:{" "}
                      {cansatTelemetry.gyroZ || "N/A"} rads/s
                    </p>
                    <div
                      onClick={() => openModal("gyro")}
                      style={{ cursor: "pointer", height: "230px" }}
                    >
                      <Line
                        ref={chartRefs.gyro}
                        data={Gyro}
                        options={getChartOptions("gyro", Gyro)}
                        redraw={false}
                        style={{ height: "270px", width: "100%" }}
                      />
                    </div>
                  </div>
                </div>
                {/* Gyro Additional Data Section */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    gap: "20px",
                    padding: "8px 0",
                    fontSize: "15px",
                    backgroundColor: "#3a3838",
                    borderRadius: "8px",
                    margin: "-40px 0px -10px 0px",
                    border: "1px solid #000",
                  }}
                >
                  <div style={{ textAlign: "center" }}>
                    <p
                      style={{
                        margin: "0px 0 2px 10px",
                        fontSize: "18px",
                        color: "#ccc",
                        fontWeight: "bold",
                      }}
                    >
                      Gyro Spin Rate
                    </p>
                    <p
                      style={{ margin: 0, fontWeight: "500", fontSize: "15px" }}
                    >
                      {cansatTelemetry.gyroSpinRate || "N/A"} rad/s
                    </p>
                  </div>
                  <div style={{ textAlign: "center" }}>
                    <p
                      style={{
                        margin: "0 0 2px 0",
                        fontSize: "18px",
                        color: "#ccc",
                        fontWeight: "bold",
                      }}
                    >
                      Gyro Direction
                    </p>
                    <p
                      style={{ margin: 0, fontWeight: "500", fontSize: "15px" }}
                    >
                      {(() => {
                        // Get the gyro direction value
                        const gyroDirectionValue =
                          cansatTelemetry.gyroDirection;

                        // Handle null, undefined, or empty values
                        if (
                          gyroDirectionValue === null ||
                          gyroDirectionValue === undefined ||
                          gyroDirectionValue === ""
                        ) {
                          return "N/A";
                        }

                        // Handle exact string matches
                        if (gyroDirectionValue === "0") {
                          return "Clockwise";
                        }
                        if (gyroDirectionValue === "1") {
                          return "Anti-clockwise";
                        }

                        // Handle numeric values
                        if (gyroDirectionValue === 0) {
                          return "Clockwise";
                        }
                        if (gyroDirectionValue === 1) {
                          return "Anti-clockwise";
                        }

                        // Handle numeric strings
                        if (
                          typeof gyroDirectionValue === "string" &&
                          !isNaN(gyroDirectionValue)
                        ) {
                          const numericValue = parseInt(gyroDirectionValue, 10);
                          return numericValue % 2 === 0
                            ? "Clockwise"
                            : "Anti-clockwise";
                        }

                        // Handle actual numbers
                        if (
                          typeof gyroDirectionValue === "number" &&
                          !isNaN(gyroDirectionValue)
                        ) {
                          return gyroDirectionValue % 2 === 0
                            ? "Clockwise"
                            : "Anti-clockwise";
                        }

                        // Fallback for unexpected values
                        return "N/A";
                      })()}
                    </p>
                  </div>
                  <div style={{ textAlign: "center" }}>
                    <p
                      style={{
                        margin: "0 10px 2px 0px",
                        fontSize: "18px",
                        color: "#ccc",
                        fontWeight: "bold",
                      }}
                    >
                      Gyro Wheel Direction
                    </p>
                    <p
                      style={{ margin: 0, fontWeight: "500", fontSize: "15px" }}
                    >
                      {cansatTelemetry.gyroWheelDirection === "00"
                        ? "Both CW"
                        : cansatTelemetry.gyroWheelDirection === "01"
                        ? "L : CW, R : ACW"
                        : cansatTelemetry.gyroWheelDirection === "10"
                        ? "L : ACW, R : CW"
                        : cansatTelemetry.gyroWheelDirection === "11"
                        ? "Both ACW"
                        : !isNaN(cansatTelemetry.gyroWheelDirection) &&
                          cansatTelemetry.gyroWheelDirection !== null &&
                          cansatTelemetry.gyroWheelDirection !== ""
                        ? (() => {
                            // Map numeric codes to descriptive labels
                            const code = parseInt(
                              cansatTelemetry.gyroWheelDirection
                            );
                            switch (code) {
                              case 1:
                                return "Clockwise";
                              case 2:
                                return "Anti-clockwise";
                              case 22:
                                return "Both ACW";
                              case 23:
                                return "Both CW";
                              case 24:
                                return "L: CW, R: ACW";
                              case 25:
                                return "L: ACW, R: CW";
                              case 26:
                                return "Both ACW";
                              default:
                                // For other values, use heuristic based on even/odd
                                return code % 2 === 0
                                  ? "Clockwise Pattern"
                                  : "Anti-clockwise Pattern";
                            }
                          })()
                        : "N/A"}
                    </p>
                  </div>
                </div>
              </div>
              <div className="physical-quantities" data-aos="slide-up">
                <div className="alt-temp-pressure">
                  <div className="altitude-box" style={{ height: "330px" }}>
                    <div
                      style={{
                        position: "relative",
                        width: "100%",
                        textAlign: "center",
                      }}
                    >
                      <h2>Altitude</h2>
                      <div
                        style={{
                          position: "absolute",
                          right: 0,
                          top: 0,
                          display: "flex",
                          gap: "8px",
                        }}
                      >
                        <button
                          className="download-chart-btn"
                          onClick={() =>
                            downloadChart(chartRefs.alt, "altitude")
                          }
                          title="Download Chart"
                        >
                          ↓
                        </button>
                        <button
                          className="download-chart-btn"
                          onClick={() => openModal("altitude")}
                          title="Expand Chart"
                          style={{ fontSize: "16px" }}
                        >
                          ⛶
                        </button>
                      </div>
                    </div>
                    <p>{cansatTelemetry.altitude || "N/A"} m</p>
                    <div
                      onClick={() => openModal("altitude")}
                      style={{ cursor: "pointer", height: "215px" }}
                    >
                      <Line
                        ref={chartRefs.alt}
                        data={Alt}
                        options={getChartOptionsNoLegend("altitude", Alt)}
                        redraw={false}
                        style={{ height: "270px", width: "100%" }}
                      />
                    </div>
                  </div>
                  <div className="temperature-box" style={{ height: "330px" }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        width: "100%",
                      }}
                    >
                      <div style={{ width: "56px" }}></div>
                      <h2 style={{ textAlign: "center", flex: 1, margin: 0 }}>
                        Temperature
                      </h2>
                      <div
                        style={{
                          display: "flex",
                          gap: "8px",
                          width: "56px",
                          justifyContent: "flex-end",
                        }}
                      >
                        <button
                          className="download-chart-btn"
                          onClick={() =>
                            downloadChart(
                              chartRefs.temp,
                              "temperature_vs_altitude"
                            )
                          }
                          title="Download Chart"
                        >
                          ↓
                        </button>
                        <button
                          className="download-chart-btn"
                          onClick={() => openModal("temperature")}
                          title="Expand Chart"
                          style={{ fontSize: "16px" }}
                        >
                          ⛶
                        </button>
                      </div>
                    </div>
                    <p>{cansatTelemetry.temperature || "N/A"} °C</p>
                    <div
                      onClick={() => openModal("temperature")}
                      style={{ cursor: "pointer", height: "215px" }}
                    >
                      <Line
                        ref={chartRefs.temp}
                        data={Temp}
                        options={getScatterChartOptionsNoLegend(
                          "temperature",
                          Temp
                        )}
                        redraw={false}
                        style={{ height: "270px", width: "100%" }}
                      />
                    </div>
                  </div>
                  <div className="pressure-box" style={{ height: "330px" }}>
                    <div
                      style={{
                        position: "relative",
                        width: "100%",
                        textAlign: "center",
                      }}
                    >
                      <h2>Pressure</h2>
                      <div
                        style={{
                          position: "absolute",
                          right: 0,
                          top: 0,
                          display: "flex",
                          gap: "8px",
                        }}
                      >
                        <button
                          className="download-chart-btn"
                          onClick={() =>
                            downloadChart(
                              chartRefs.press,
                              "pressure_vs_altitude"
                            )
                          }
                          title="Download Chart"
                        >
                          ↓
                        </button>
                        <button
                          className="download-chart-btn"
                          onClick={() => openModal("pressure")}
                          title="Expand Chart"
                          style={{ fontSize: "16px" }}
                        >
                          ⛶
                        </button>
                      </div>
                    </div>
                    <p>{cansatTelemetry.pressure || "N/A"} hPa</p>
                    <div
                      onClick={() => openModal("pressure")}
                      style={{ cursor: "pointer", height: "215px" }}
                    >
                      <Line
                        ref={chartRefs.press}
                        data={Press}
                        options={getScatterChartOptionsNoLegend(
                          "pressure",
                          Press
                        )}
                        redraw={false}
                        style={{ height: "270px", width: "100%" }}
                      />
                    </div>
                  </div>
                </div>
                <div className="voltage">
                  Voltage: {cansatTelemetry.voltage || "N/A"} V
                </div>
              </div>
            </div>

            <div className="right-section" data-aos="slide-left">
              <FlightSoftwareState
                currentState={currentPayloadState}
                mode="payload"
              />
              <div className="command-grid">
                <div className="recent-commands">
                  <h2>Recent Command Given</h2>
                  <button className="recent-command">
                    {recentCommand || "No Command"}
                  </button>
                </div>
                <div className="commands-box">
                  <h2>Commands</h2>
                  <button
                    className="commands"
                    onClick={() => sendCommand("set_time_0")}
                  >
                    Set time to 0
                  </button>
                  <button
                    className="commands"
                    onClick={() =>
                      sendCommand(
                        isTelemetryActive
                          ? "stop_telemetry"
                          : "resume_telemetry"
                      )
                    }
                    style={{
                      backgroundColor: isTelemetryActive
                        ? "#fe8383"
                        : "#80f780",
                      color: "#000",
                      fontWeight: "bolder",
                    }}
                  >
                    {isTelemetryActive ? "Stop Telemetry" : "Resume Telemetry"}
                  </button>
                </div>
                <div className="packet-count-box">
                  <h2>Packet Count</h2>
                  <p className="packet-count">
                    Sent: {cansatTelemetry.sent || 0}, Received:{" "}
                    {cansatTelemetry.received || 0}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Full-page Modal for Charts */}
      {isModalOpen && expandedChartType && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            width: "100vw",
            height: "100vh",
            backgroundColor: "rgba(0, 0, 0, 0.9)",
            zIndex: 9999,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
          }}
          onClick={closeModal}
        >
          <div
            style={{
              backgroundColor: "#201f1f",
              padding: "20px",
              borderRadius: "10px",
              width: "90vw",
              height: "90vh",
              display: "flex",
              flexDirection: "column",
              position: "relative",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "20px",
              }}
            >
              <div>
                <h2 style={{ color: "#ffffff", margin: 0 }}>
                  {getChartDataAndOptions(expandedChartType).title}
                </h2>
                {/* Scale Information for all charts except Trajectory */}
                {expandedChartType !== "gnssMap" &&
                  expandedChartType !== "simulation3D" &&
                  expandedChartType !== "trajectory" &&
                  expandedChartType !== "trajectory3D" && (
                    <div
                      style={{
                        color: "#cccccc",
                        fontSize: "12px",
                        marginTop: "5px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "3px",
                      }}
                    >
                      <span style={{ fontWeight: "bold", color: "#5ce1e6" }}>
                        Scale:
                      </span>
                      <span>
                        On X-axis: 1 unit ={" "}
                        {gridScale.xInterval
                          ? gridScale.xInterval.toFixed(2)
                          : "Calculating..."}{" "}
                        {gridScale.xUnit}
                      </span>
                      <span>
                        On Y-axis: 1 unit ={" "}
                        {gridScale.yInterval
                          ? gridScale.yInterval.toFixed(2)
                          : "Calculating..."}{" "}
                        {gridScale.yUnit}
                      </span>
                    </div>
                  )}
              </div>
              <div style={{ display: "flex", gap: "10px" }}>
                {expandedChartType !== "gnssMap" &&
                  expandedChartType !== "simulation3D" && (
                    <button
                      onClick={() => {
                        const { filename } =
                          getChartDataAndOptions(expandedChartType);
                        downloadChart(modalChartRef, filename);
                      }}
                      style={{
                        backgroundColor: "#5ce1e6",
                        color: "#000",
                        border: "none",
                        borderRadius: "5px",
                        padding: "10px 15px",
                        cursor: "pointer",
                        fontSize: "16px",
                        fontWeight: "bold",
                      }}
                      title="Download Chart"
                    >
                      ↓
                    </button>
                  )}
                <button
                  onClick={closeModal}
                  style={{
                    backgroundColor: "#5ce1e6",
                    color: "#000",
                    border: "none",
                    borderRadius: "5px",
                    padding: "10px 15px",
                    cursor: "pointer",
                    fontSize: "16px",
                    fontWeight: "bold",
                  }}
                >
                  ✕
                </button>
              </div>
            </div>
            <div style={{ flex: 1, width: "100%", backgroundColor: "#201f1f" }}>
              {(() => {
                switch (expandedChartType) {
                  case "trajectory":
                    return (
                      <ReactECharts
                        ref={modalChartRef}
                        option={getTrajectoryOptions()}
                        style={{ height: "100%", width: "100%" }}
                      />
                    );
                  case "gnssMap":
                    return (
                      <iframe
                        key={`modal-gnss-${isModalOpen}-${
                          cansatTelemetry.lat || 26
                        }-${cansatTelemetry.long || 84}`}
                        title="GNSS Map"
                        width="100%"
                        height="100%"
                        frameBorder="0"
                        src={`http://localhost:3000/map-with-marker`}
                        ref={mapRefs.modalGnssMap}
                      />
                    );
                  case "simulation3D":
                    return <Map modelPath={"/assets/cansat.glb"} />;
                  default:
                    return (
                      <Line
                        ref={modalChartRef}
                        data={getChartDataAndOptions(expandedChartType).data}
                        options={{
                          ...getChartDataAndOptions(expandedChartType).options,
                          responsive: true,
                          maintainAspectRatio: false,
                          aspectRatio: 1.3, // Maintain wider aspect ratio in modal
                          plugins: {
                            ...getChartDataAndOptions(expandedChartType).options
                              .plugins,
                            legend: {
                              ...getChartDataAndOptions(expandedChartType)
                                .options.plugins.legend,
                              labels: {
                                ...getChartDataAndOptions(expandedChartType)
                                  .options.plugins.legend.labels,
                                color: "#ffffff",
                              },
                            },
                          },
                          scales: {
                            ...getChartDataAndOptions(expandedChartType).options
                              .scales,
                            x: {
                              ...getChartDataAndOptions(expandedChartType)
                                .options.scales.x,
                              title: {
                                ...getChartDataAndOptions(expandedChartType)
                                  .options.scales.x.title,
                                color: "#ffffff",
                              },
                              ticks: {
                                ...getChartDataAndOptions(expandedChartType)
                                  .options.scales.x.ticks,
                                color: "#ffffff",
                                // Ensure uniform tick spacing
                                autoSkip: true,
                                maxTicksLimit: 10,
                              },
                              grid: {
                                color: "rgba(255, 255, 255, 0.1)",
                                lineWidth: 1,
                                drawBorder: true,
                                drawOnChartArea: true,
                                drawTicks: true,
                                borderDash: [5, 5],
                                borderDashOffset: 0,
                              },
                            },
                            y: {
                              ...getChartDataAndOptions(expandedChartType)
                                .options.scales.y,
                              title: {
                                ...getChartDataAndOptions(expandedChartType)
                                  .options.scales.y.title,
                                color: "#ffffff",
                              },
                              ticks: {
                                ...getChartDataAndOptions(expandedChartType)
                                  .options.scales.y.ticks,
                                color: "#ffffff",
                                // Ensure uniform tick spacing
                                autoSkip: true,
                                maxTicksLimit: 10,
                              },
                              grid: {
                                color: "rgba(255, 255, 255, 0.1)",
                                lineWidth: 1,
                                drawBorder: true,
                                drawOnChartArea: true,
                                drawTicks: true,
                                borderDash: [5, 5],
                                borderDashOffset: 0,
                              },
                            },
                          },
                        }}
                        redraw={false}
                      />
                    );
                }
              })()}
            </div>
          </div>
        </div>
      )}

      {isTelemetryTableOpen && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            width: "100vw",
            height: "100vh",
            backgroundColor: "rgba(0, 0, 0, 0.9)",
            zIndex: 9999,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
          }}
          onClick={() => setIsTelemetryTableOpen(false)}
        >
          <div
            style={{
              backgroundColor: "#201f1f",
              padding: "20px",
              borderRadius: "10px",
              width: "95vw",
              height: "90vh",
              display: "flex",
              flexDirection: "column",
              position: "relative",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "20px",
              }}
            >
              <div>
                <h2 style={{ color: "#ffffff", margin: 0 }}>
                  Telemetry Data Log ({telemetryTableData.length} entries)
                </h2>
              </div>
              <button
                onClick={() => setIsTelemetryTableOpen(false)}
                style={{
                  backgroundColor: "#5ce1e6",
                  color: "#000",
                  border: "none",
                  borderRadius: "5px",
                  padding: "10px 15px",
                  cursor: "pointer",
                  fontSize: "16px",
                  fontWeight: "bold",
                }}
              >
                ✕
              </button>
            </div>
            <div
              style={{
                flex: 1,
                overflow: "auto",
                border: "1px solid #444",
                borderRadius: "5px",
              }}
            >
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  backgroundColor: "#2a2a2a",
                }}
              >
                <thead
                  style={{
                    position: "sticky",
                    top: 0,
                    backgroundColor: "#333",
                    zIndex: 1,
                  }}
                >
                  <tr>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Timestamp
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Lat
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Long
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      navicLat
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      navicLong
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Avg Vel
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Gyro Spin Rate
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Gyro Direction
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Gyro Wheel Dir
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Gyro X
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Gyro Y
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Gyro Z
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Accel X
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Accel Y
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Accel Z
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Altitude
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Temperature
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Pressure
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Voltage
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Sent
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      Received
                    </th>
                    <th
                      style={{
                        padding: "12px 8px",
                        textAlign: "left",
                        color: "#ffffff",
                        borderBottom: "2px solid #5ce1e6",
                        fontSize: "12px",
                      }}
                    >
                      State
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {telemetryTableData.map((data, index) => (
                    <tr
                      key={index}
                      style={{
                        backgroundColor: index % 2 === 0 ? "#2a2a2a" : "#333",
                      }}
                    >
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {data.timestamp || "N/A"}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.lat, 6)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.long, 6)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.navicLat, 6)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.navicLong, 6)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.avgVel, 2)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.gyroSpinRate, 2)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {(() => {
                          // Get the gyro direction value
                          const gyroDirectionValue = data.gyroDirection;

                          // Handle null, undefined, or empty values
                          if (
                            gyroDirectionValue === null ||
                            gyroDirectionValue === undefined ||
                            gyroDirectionValue === ""
                          ) {
                            return "N/A";
                          }

                          // Handle exact string matches
                          if (gyroDirectionValue === "0") {
                            return "Clockwise";
                          }
                          if (gyroDirectionValue === "1") {
                            return "Anti-clockwise";
                          }

                          // Handle numeric values
                          if (gyroDirectionValue === 0) {
                            return "Clockwise";
                          }
                          if (gyroDirectionValue === 1) {
                            return "Anti-clockwise";
                          }

                          // Handle numeric strings
                          if (
                            typeof gyroDirectionValue === "string" &&
                            !isNaN(gyroDirectionValue)
                          ) {
                            const numericValue = parseInt(
                              gyroDirectionValue,
                              10
                            );
                            return numericValue % 2 === 0
                              ? "Clockwise"
                              : "Anti-clockwise";
                          }

                          // Handle actual numbers
                          if (
                            typeof gyroDirectionValue === "number" &&
                            !isNaN(gyroDirectionValue)
                          ) {
                            return gyroDirectionValue % 2 === 0
                              ? "Clockwise"
                              : "Anti-clockwise";
                          }

                          // Fallback for unexpected values
                          return "N/A";
                        })()}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {data.gyroWheelDirection === "00"
                          ? "Both Clockwise"
                          : data.gyroWheelDirection === "01"
                          ? "X Clockwise, Y Anti-clockwise"
                          : data.gyroWheelDirection === "10"
                          ? "X Anti-clockwise, Y Clockwise"
                          : data.gyroWheelDirection === "11"
                          ? "Both Anti-clockwise"
                          : !isNaN(data.gyroWheelDirection) &&
                            data.gyroWheelDirection !== null &&
                            data.gyroWheelDirection !== ""
                          ? (() => {
                              // Map numeric codes to descriptive labels
                              const code = parseInt(data.gyroWheelDirection);
                              switch (code) {
                                case 1:
                                  return "Clockwise";
                                case 2:
                                  return "Anti-clockwise";
                                case 22:
                                  return "Both ACW";
                                case 23:
                                  return "Both CW";
                                case 24:
                                  return "L: CW, R: ACW";
                                case 25:
                                  return "L: ACW, R: CW";
                                case 26:
                                  return "Both ACW";
                                default:
                                  // For other values, use heuristic based on even/odd
                                  return code % 2 === 0
                                    ? "Clockwise Pattern"
                                    : "Anti-clockwise Pattern";
                              }
                            })()
                          : "N/A"}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.gyroX, 2)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.gyroY, 2)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.gyroZ, 2)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.accelerometerX, 2)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.accelerometerY, 2)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.accelerometerZ, 2)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.altitude, 2)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.temperature, 2)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.pressure, 2)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {formatValue(data.voltage, 2)}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {data.sent || "N/A"}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {data.received || "N/A"}
                      </td>
                      <td
                        style={{
                          padding: "8px",
                          color: "#ffffff",
                          fontSize: "11px",
                          borderBottom: "1px solid #444",
                        }}
                      >
                        {getStateName(data.state)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      {showConfirmDialog && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            width: "100vw",
            height: "100vh",
            backgroundColor: "rgba(0, 0, 0, 0.8)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
          onClick={() => setShowConfirmDialog(false)}
        >
          <div
            style={{
              backgroundColor: "#201f1f",
              padding: "30px",
              borderRadius: "10px",
              width: "400px",
              maxWidth: "90vw",
              border: "2px solid #5ce1e6",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              style={{
                color: "#ffffff",
                marginBottom: "20px",
                textAlign: "center",
              }}
            >
              Confirm Action
            </h2>
            <p
              style={{
                color: "#ffffff",
                marginBottom: "30px",
                textAlign: "center",
              }}
            >
              Do you want to delete all telemetry data when setting time to 0?
            </p>
            <div
              style={{ display: "flex", gap: "15px", justifyContent: "center" }}
            >
              <button
                onClick={() => handleConfirmDialog(true)}
                style={{
                  backgroundColor: "#fe8383",
                  color: "#000",
                  border: "none",
                  borderRadius: "5px",
                  padding: "12px 24px",
                  cursor: "pointer",
                  fontSize: "16px",
                  fontWeight: "bold",
                }}
              >
                Yes
              </button>
              <button
                onClick={() => handleConfirmDialog(false)}
                style={{
                  backgroundColor: "#5ce1e6",
                  color: "#000",
                  border: "none",
                  borderRadius: "5px",
                  padding: "12px 24px",
                  cursor: "pointer",
                  fontSize: "16px",
                  fontWeight: "bold",
                }}
              >
                No
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default Cansat;
