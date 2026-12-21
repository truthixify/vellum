use molecule_codegen::{Compiler, Language};
use std::{env, fs, path::PathBuf};

fn main() {
    println!("cargo:rerun-if-changed=claim.mol");
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    for (module, language) in [
        ("lazy", Language::RustLazyReader),
        ("entity", Language::Rust),
    ] {
        let directory = out.join(module);
        fs::create_dir_all(&directory).expect("create bindings directory");
        Compiler::new()
            .input_schema_file("claim.mol")
            .generate_code(language)
            .output_dir(directory)
            .run()
            .expect("generate claim bindings");
    }
}
