import React from "react";
import  { useEffect, useState } from "react";
import "./NavBar.css";

const NavBar = () => {
  const [sticky, setSticky] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 20) {
        setSticky(true);
      } else {
        setSticky(false);
      }
    };

    window.addEventListener("scroll", handleScroll);

    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);

  return (
    <nav className={sticky ? "sticky" : ""}>
      <div className="nav-content">
        <div className="logo" data-aos="fade-down">
          <div className="left-logos">
            <a href="https://kjsce.somaiya.edu/en/"><img className='navbar-logo' src='/assets/images/Logos/somaiya white.png' alt='KJSCE-logo' /></a>
            <a href="https://www.somaiya.edu/en/"><img className='navbar-logo' src='/assets/images/Logos/somaiya trust.png' alt='Somaiya_Vidyavihar_University-logo' /></a>
          </div>
          <div className="center-logo">
            <a href="/"><img className='ssrp-logo' src='/assets/images/Logos/logo.png' alt='Ssrp-logo' /></a>
          </div>
          <div className="right-logos">
            <a href="https://www.isro.gov.in/"><img className='navbar-logo' src='/assets/images/Logos/isro.png' alt='ISRO-logo' /></a>
            <a href="https://www.inspace.gov.in/inspace"><img className='navbar-logo' src='/assets/images/Logos/inspace.png' alt='InSpace-logo' /></a>
            <a href="https://www.aerosocietyindia.co.in/"><img className='navbar-logo' src='/assets/images/Logos/Aero-soc-of-i.png' alt='Aero-soc-of-i-logo' /></a>
          </div>
        </div>
      </div>
    </nav>
  );
};

export default NavBar;