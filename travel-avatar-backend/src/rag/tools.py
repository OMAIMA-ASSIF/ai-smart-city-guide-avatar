"""
Tools for Morocco Travel Assistant
"""

# from langchain_tavily import TavilySearch
from langchain_google_community import GoogleGeocodingTool
from langchain_core.tools import tool
from typing import Dict, List, Union, Literal
from pydantic import BaseModel, Field
from src.config import config

from langchain_community.utilities import GoogleSerperAPIWrapper


class SearchInput(BaseModel):
    query: str = Field(description="Search query")


_serper = GoogleSerperAPIWrapper()


@tool(args_schema=SearchInput)
def search_web(query: str) -> str:
    """Search web for Morocco travel info."""
    try:
        result = _serper.run(query)
        return result
    except Exception as e:
        return f"Search error: {str(e)}"

def get_search_tools():
    """Returns list of search tools for the agent."""


    return [search_web]

class GeocodingInput(BaseModel):
    """Input schema for geocoding tool."""

    type: Literal["single", "multiple"] = Field(
        description="Type of search: 'single' for one place, 'multiple' for comma-separated places"
    )
    query: str = Field(
        description="Location query. For multiple: 'Place1, Place2, Place3'"
    )


# Initialize base Google tool globally
try:
    _base_tool = GoogleGeocodingTool(
        google_api_key=config.GOOGLE_MAPS_API_KEY,
        max_results=10,
        language="en",
    )
except Exception as e:
    raise ValueError(
        f"Failed to initialize geocoding tool. Check your GOOGLE_MAPS_API_KEY: {str(e)}"
    )


@tool(args_schema=GeocodingInput)
def geocode_locations(type: str, query: str) -> Union[Dict, List[Dict]]:
    """
    Geocode location(s) to get coordinates for display on map.
    Use type='single' for one place, type='multiple' for comma-separated places.
    Returns: {lat, lng, name, desc} for single, or List of same for multiple.
    If error occurs, returns {error: True, message: 'description'}.

    Examples:
    - Single: type='single', query='Hassan II Mosque, Casablanca'
    - Multiple: type='multiple', query='Jamaa el-Fna, Koutoubia, Majorelle Garden'
    """
    # Validate input
    if not query or not query.strip():
        return {
            "error": True,
            "message": "Query is empty. Please provide a location name (e.g., 'Hassan II Mosque' or 'Marrakech, Morocco')",
        }

    if type not in ["single", "multiple"]:
        return {
            "error": True,
            "message": f"Invalid type '{type}'. Use 'single' for one place or 'multiple' for comma-separated places.",
        }

    # Call base tool with error handling
    try:
        raw_results = _base_tool.invoke({"query": query.strip()})
    except Exception as e:
        error_msg = str(e).lower()

        # Handle specific error types
        if "api key" in error_msg or "authentication" in error_msg:
            return {
                "error": True,
                "message": "API key is invalid or missing. The geocoding service cannot authenticate. This is a server side problem.",
            }
        elif "quota" in error_msg or "limit" in error_msg:
            return {
                "error": True,
                "message": "API quota exceeded. Daily or per-minute request limit reached. Try again later. This is a server side error",
            }
        elif (
            "network" in error_msg
            or "connection" in error_msg
            or "timeout" in error_msg
        ):
            return {
                "error": True,
                "message": "Network error. Could not connect to geocoding service. Check internet connection and try again.",
            }
        else:
            return {
                "error": True,
                "message": f"Geocoding service error: {str(e)}. Try rephrasing the location query.",
            }

    # Check if results exist
    if not raw_results or len(raw_results) == 0:
        return {
            "error": True,
            "message": f"No results found for '{query}'. Try using a more specific location name or check spelling.",
        }

    # Format results
    formatted = []
    try:
        for result in raw_results:
            addr = result.get("address", {})
            geo = result.get("geometry", {}).get("location", {})
            meta = result.get("metadata", {})

            # Validate essential fields
            if not geo.get("lat") or not geo.get("lng"):
                continue

            # Build description from available data
            desc_parts = []
            if addr.get("locality"):
                desc_parts.append(addr["locality"])
            if addr.get("state") and addr.get("state") != addr.get("locality"):
                desc_parts.append(addr["state"])
            if addr.get("country"):
                desc_parts.append(addr["country"])

            # Add place type if interesting
            types = meta.get("types", [])
            if "tourist_attraction" in types:
                desc_parts.insert(0, "Tourist Attraction")
            elif "establishment" in types and "point_of_interest" in types:
                desc_parts.insert(0, "Point of Interest")

            location = {
                "lat": geo["lat"],
                "lng": geo["lng"],
                "name": addr.get("full", query),
                "desc": " - ".join(desc_parts) if desc_parts else None,
            }
            formatted.append(location)
    except Exception as e:
        return {
            "error": True,
            "message": f"Error processing geocoding results: {str(e)}. The response format may be unexpected.",
        }

    # Check if we have valid formatted results
    if not formatted:
        return {
            "error": True,
            "message": f"Found results but could not extract coordinates for '{query}'. Try a different location query.",
        }

    # Return based on type
    if type == "single":
        # For single, return only the first (most relevant) result
        return formatted[0]
    else:
        # For multiple, return all results
        return formatted


