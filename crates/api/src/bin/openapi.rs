//! Prints the contract's OpenAPI document, which `cargo quoll gen` writes to web/openapi.json.

fn main() {
    println!("{}", arc_api::Api::openapi().to_json_pretty());
}
