"""
Test script to see how each tool responds
"""

from langchain_community.tools import WikipediaQueryRun, DuckDuckGoSearchRun
from langchain_community.utilities import WikipediaAPIWrapper


def test_wikipedia():
    """Test Wikipedia tool"""
    print("=" * 60)
    print("TESTING WIKIPEDIA")
    print("=" * 60)

    wikipedia = WikipediaQueryRun(
        api_wrapper=WikipediaAPIWrapper(top_k_results=1, doc_content_chars_max=3000)
    )
    

    query = "Hassan II Mosque Morocco"
    print(f"\nQuery: {query}\n")

    try:
        result = wikipedia.run(query)
        print("Response:")
        print(result)
    except Exception as e:
        print(f"Error: {e}")

    print("\n" + "=" * 60 + "\n")


def test_duckduckgo():
    """Test DuckDuckGo tool"""
    print("=" * 60)
    print("TESTING DUCKDUCKGO")
    print("=" * 60)

    search = DuckDuckGoSearchRun()

    query = "best time to visit Marrakech Morocco"
    print(f"\nQuery: {query}\n")

    try:
        result = search.run(query)
        print("Response:")
        print(result)
    except Exception as e:
        print(f"Error: {e}")

    print("\n" + "=" * 60 + "\n")


if __name__ == "__main__":
    # Test both tools
    test_wikipedia()
    test_duckduckgo()

    # You can add more test queries here
    print("\n" + "=" * 60)
    print("CUSTOM TEST - Wikipedia")
    print("=" * 60)

    wiki = WikipediaQueryRun(api_wrapper=WikipediaAPIWrapper())
    custom_query = "Chefchaouen blue city"
    print(f"\nQuery: {custom_query}\n")
    print("Response:")
    print(wiki.run(custom_query))
