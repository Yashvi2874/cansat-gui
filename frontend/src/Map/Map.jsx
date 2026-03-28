import React, { useMemo, useEffect, useState, useRef } from "react";
import {
  MapContainer,
  ZoomControl,
  Marker,
  Popup,
  useMap,
  TileLayer,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";

const CenterUpdater = ({ center, zoom }) => {
  const map = useMap();
  useEffect(() => {
    if (
      center &&
      Array.isArray(center) &&
      !center.some((v) => isNaN(Number(v)))
    ) {
      map.setView(center, zoom);
      setTimeout(() => {
        try {
          map.invalidateSize();
        } catch {}
      }, 0);
    }
  }, [map, center?.[0], center?.[1], zoom]);
  return null;
};

const GnssMap = ({
  lat,
  long,
  zoom = 180,
  height = "100%",
  width = "100%",
  mapRef,
}) => {
  const [styleId, setStyleId] = useState("basic");
  const [styleMaxZoom, setStyleMaxZoom] = useState(14);
  const [fallbackCenter, setFallbackCenter] = useState([26, 84]);
  const [fallbackZoom, setFallbackZoom] = useState(13);
  const [boundsLatLng, setBoundsLatLng] = useState(null);
  const [useFallbackTiles, setUseFallbackTiles] = useState(false);
  const tileLayerRef = useRef(null);

  useEffect(() => {
    const loadMapConfig = async () => {
      try {
        // Try to detect available styles from TileServer on port 8080
        const stylesResponse = await fetch("http://localhost:8080/styles.json");
        if (!stylesResponse.ok) {
          console.warn(
            `TileServer responded with status ${stylesResponse.status}. Switching to fallback tiles.`
          );
          setUseFallbackTiles(true);
          return;
        }

        const styles = await stylesResponse.json();
        const first = Array.isArray(styles) && styles.length > 0 ? styles[0] : null;
        if (first && first.id) {
          setStyleId(first.id);
          if (typeof first.maxzoom === "number") setStyleMaxZoom(first.maxzoom);
        }

        // Load map TileJSON for proper bounds/center
        try {
          const tileJsonResponse = await fetch("http://localhost:8080/data/map.json");
          if (tileJsonResponse.ok) {
            const tileJson = await tileJsonResponse.json();
            if (Array.isArray(tileJson.center) && tileJson.center.length >= 2) {
              const lon = parseFloat(tileJson.center[0]);
              const latc = parseFloat(tileJson.center[1]);
              const zm =
                tileJson.center.length > 2
                  ? parseInt(tileJson.center[2], 10)
                  : fallbackZoom;
              if (!isNaN(latc) && !isNaN(lon)) setFallbackCenter([latc, lon]);
              if (!isNaN(zm)) setFallbackZoom(zm);
            }
            if (Array.isArray(tileJson.bounds) && tileJson.bounds.length === 4) {
              setBoundsLatLng([
                [tileJson.bounds[1], tileJson.bounds[0]],
                [tileJson.bounds[3], tileJson.bounds[2]],
              ]);
            }
          }
        } catch (error) {
          console.warn("Failed to load map TileJSON, using defaults:", error);
        }
      } catch (error) {
        console.warn(
          "TileServer on port 8080 is unavailable. Using fallback OpenStreetMap tiles.",
          error
        );
        setUseFallbackTiles(true);
      }
    };

    loadMapConfig();
  }, [fallbackZoom]);
  const isValidPosition =
    lat !== undefined &&
    long !== undefined &&
    lat !== null &&
    long !== null &&
    !isNaN(Number(lat)) &&
    !isNaN(Number(long));

  const center = isValidPosition
    ? [parseFloat(lat), parseFloat(long)]
    : fallbackCenter;

  const styleRasterUrl = useMemo(() => {
    // Always use local tile server - no internet fallback
    return `http://localhost:8080/styles/${styleId}/{z}/{x}/{y}.png`;
  }, [styleId]);

  // After tiles load, revalidate size to ensure paint in modal/hidden containers
  useEffect(() => {
    const map = mapRef && mapRef.current ? mapRef.current : null;
    const layer = tileLayerRef.current;
    if (!map || !layer || typeof layer.on !== "function") return;
    const onLoad = () => {
      try {
        map.invalidateSize(false);
      } catch {}
    };
    layer.on("load", onLoad);
    layer.on("tileerror", () => {
      // If tiles fail to load and we're not already using fallback, switch to fallback
      if (!useFallbackTiles) {
        console.warn("Local tiles failed to load, switching to OpenStreetMap fallback");
        setUseFallbackTiles(true);
      }
    });
    return () => {
      try {
        layer.off("load", onLoad);
        layer.off("tileerror", null);
      } catch {}
    };
  }, [styleId, useFallbackTiles]);

  return (
    <div style={{ height, width }}>
      <MapContainer
        center={center}
        zoom={Math.min(zoom, useFallbackTiles ? 19 : styleMaxZoom)}
        maxZoom={useFallbackTiles ? 19 : styleMaxZoom}
        minZoom={0}
        maxBounds={boundsLatLng || undefined}
        maxBoundsViscosity={boundsLatLng ? 1.0 : 0}
        style={{ height: "100%", width: "100%" }}
        zoomControl={false}
        whenCreated={(instance) => {
          if (mapRef && typeof mapRef === "object") {
            mapRef.current = instance;
          }
        }}
      >
        <CenterUpdater
          center={center}
          zoom={
            isValidPosition
              ? Math.min(zoom, useFallbackTiles ? 19 : styleMaxZoom)
              : Math.min(fallbackZoom, useFallbackTiles ? 19 : styleMaxZoom)
          }
        />
        <TileLayer
          ref={tileLayerRef}
          url={`${styleRasterUrl}?t=${Date.now() % 100000}`}
          maxZoom={styleMaxZoom}
          attribution=""
          tileSize={256}
          noWrap={true}
          crossOrigin
          zIndex={1}
          detectRetina={false}
        />
        {isValidPosition && (
          <Marker position={center} key={`${center[0]}-${center[1]}`}>
            <Popup>
              Cansat Location
              <br />
              Lat: {parseFloat(lat).toFixed(6)}, Long:{" "}
              {parseFloat(long).toFixed(6)}
            </Popup>
          </Marker>
        )}
        <ZoomControl position="bottomright" />
      </MapContainer>
    </div>
  );
};

export default GnssMap;
